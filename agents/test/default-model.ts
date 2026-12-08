// default-model.ts checks the site's published default router: the manifest
// names the in-browser model, the page shows its size, and nothing downloads
// until the visitor selects the button. A fake web-llm.js stands in for WebLLM.
import assert from "node:assert/strict";
import type { Browser } from "playwright";
import { ask, DOCS, openSession, stub } from "./harness.ts";
import { FAKE_WEBLLM } from "./stub-webllm.ts";

/** Router is the manifest's llm_router entry. */
interface Router {
  base_url: string;
  mock: boolean;
  model: string;
  byok_router: string;
}

/** checkDefaultModel runs the default-router check. */
export async function checkDefaultModel(browser: Browser): Promise<void> {
  const manifest = (await (await fetch(`${DOCS}agent-manifest.json`)).json()) as { llm_router: Router };
  const router = manifest.llm_router;
  assert.equal(router.base_url, `${DOCS}webllm/v1`, "the manifest publishes the in-page router");
  assert.equal(router.mock, false);
  assert.ok(router.model, "the manifest names a model");
  assert.ok(router.byok_router, "the manifest keeps a router for the visitor's own key");

  const start = stub.log.length;
  const { page, context, requests } = await openSession(browser, {
    byok: false,
    prepare: async (ctx) => {
      // Headless Chrome may lack WebGPU; the fake engine doesn't need it.
      await ctx.addInitScript(() => {
        if (!("gpu" in navigator)) Object.defineProperty(Navigator.prototype, "gpu", { value: {} });
      });
      await ctx.route(`${DOCS}webllm/web-llm.js`, (route) =>
        route.fulfill({ body: FAKE_WEBLLM, headers: { "Content-Type": "text/javascript" } }),
      );
    },
  });
  const download = page.locator('[data-wazoo-model="download"]');
  assert.match(await download.innerText(), /Download about \d+ MB and use/, "the size shows before download");
  const early = requests.filter((r) => r.url.endsWith("/web-llm.js"));
  assert.equal(early.length, 0, "no model download before the click");

  await Promise.all([page.waitForEvent("load"), download.click()]);
  await page.waitForFunction(() => Boolean((globalThis as { __nsweb?: unknown }).__nsweb));
  assert.match(await page.locator(".wazoo-default-model").innerText(), /running in this browser/);
  const answer = await ask(page, "What does @wazootech/sparql-engine do?");
  assert.match(answer, /SPARQL/);
  const calls = stub.log.slice(start);
  assert.ok(calls.length > 0 && calls.every((r) => r.path === "/webllm"), "every model call ran in the page");
  assert.ok(
    !requests.some((r) => r.url.includes("/webllm/v1/")),
    "no request to the in-page router left the browser",
  );
  await context.close();
}
