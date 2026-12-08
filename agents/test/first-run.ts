// first-run.ts checks what a new visitor sees before the model is downloaded:
// the free in-browser model comes first and BYOK second, a failed download
// offers a retry, and the page loads with no error responses.
import assert from "node:assert/strict";
import type { Browser } from "playwright";
import { DOCS, openSession } from "./harness.ts";
import { FLAKY_WEBLLM } from "./stub-webllm.ts";

/** checkFirstRun checks the badge, welcome message and download retry. */
export async function checkFirstRun(browser: Browser): Promise<void> {
  const { page, context } = await openSession(browser, {
    byok: false,
    prepare: async (ctx) => {
      await ctx.addInitScript(() => {
        if (!("gpu" in navigator)) Object.defineProperty(Navigator.prototype, "gpu", { value: {} });
      });
      await ctx.route(`${DOCS}webllm/web-llm.js`, (route) =>
        route.fulfill({ body: FLAKY_WEBLLM, headers: { "Content-Type": "text/javascript" } }),
      );
    },
  });
  await page.locator('[data-wazoo-model="download"]').waitFor();
  const badge = await page.locator(".ns-llmbadge").innerText();
  assert.match(badge, /^Free in-browser model \(download about \d+ MB\)$/, "the badge offers the free model");
  const welcome = await page.locator(".ns-msgs .ns-msg.bot").first().innerText();
  const free = welcome.indexOf("free in-browser model");
  assert.ok(free >= 0 && free < welcome.indexOf("your own key"), "the welcome offers the free model before BYOK");
  assert.equal(await page.locator("details.ns-settings[open]").count(), 0, "settings start closed");

  await page.locator('[data-wazoo-model="download"]').click();
  const retry = page.locator('[data-wazoo-model="retry"]');
  await retry.waitFor();
  const status = await page.locator('.wazoo-default-model [role="status"]').innerText();
  assert.match(status, /download was interrupted/, "the failure is explained");
  assert.doesNotMatch(status, /TypeError/, "no raw error");
  await Promise.all([page.waitForEvent("load"), retry.click()]);
  await page.waitForFunction(() => Boolean((globalThis as { __nsweb?: unknown }).__nsweb));
  assert.match(await page.locator(".wazoo-default-model").innerText(), /running in this browser/);
  await context.close();
}

/** checkCleanLoad checks the page's headers and that nothing on it fails to load. */
export async function checkCleanLoad(browser: Browser): Promise<void> {
  const response = await fetch(DOCS);
  assert.match(response.headers.get("cache-control") ?? "", /no-transform/, "no-transform blocks beacon injection");
  assert.equal((await fetch(`${DOCS}favicon.svg`)).status, 200, "the favicon exists");
  const context = await browser.newContext();
  const page = await context.newPage();
  // CDP sees the favicon request, which Playwright's page events skip.
  const cdp = await context.newCDPSession(page);
  const failed: string[] = [];
  cdp.on("Network.responseReceived", (event) => {
    if (event.response.status >= 400) failed.push(`${event.response.status} ${event.response.url}`);
  });
  await cdp.send("Network.enable");
  await page.goto(DOCS);
  await page.waitForFunction(() => Boolean((globalThis as { __nsweb?: unknown }).__nsweb));
  await page.waitForTimeout(1_000);
  assert.deepEqual(failed, [], "no error responses on load");
  await context.close();
}
