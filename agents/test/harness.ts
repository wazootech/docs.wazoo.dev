// harness.ts drives the nsDeploy UI in Chromium for the e2e test. DOCS_URL
// and PEER_URL point it at live sites; the defaults are the wrangler dev ports.
import type { Browser, BrowserContext, Page } from "playwright";
import { createStub, routeStub, STUB_ORIGIN } from "./stub-router.ts";

/** DOCS is the docs agent site's webroot, ending in a slash. */
export const DOCS = (process.env.DOCS_URL ?? "http://127.0.0.1:8791/agents/").replace(/\/?$/, "/");
/** PEER is the glossary peer's webroot, ending in a slash. */
export const PEER = (process.env.PEER_URL ?? "http://localhost:8792/").replace(/\/?$/, "/");
/** PEER_ORIGIN is the glossary peer's origin. */
export const PEER_ORIGIN = new URL(PEER).origin;
/** ROUTER is the stub's OpenAI-compatible base URL. */
export const ROUTER = `${STUB_ORIGIN}/v1`;
/** stub is the scripted model every session reaches. */
export const stub = createStub();
/** KEY is a fake BYOK key. It only ever reaches the stub router. */
export const KEY = "fake-key-for-e2e-tests";

/** Seen is one request the browser made, with every header it sent. */
export interface Seen {
  url: string;
  headers: Record<string, string>;
}

/** Session is one browser context on the docs agent site. */
export interface Session {
  context: BrowserContext;
  page: Page;
  requests: Seen[];
}

/** Decision answers a consent card. */
export type Decision = "allow" | "always" | "decline";

/** SessionOptions adjusts a session before the page loads. */
export interface SessionOptions {
  /** prepare runs before navigation, e.g. to add request routes. */
  prepare?: (context: BrowserContext) => Promise<unknown>;
  /** byok sets up the stub as the visitor's own router; default true. */
  byok?: boolean;
}

/** openSession opens the docs site with the stub router set up as BYOK. */
export async function openSession(
  browser: Browser,
  options: SessionOptions = {},
): Promise<Session> {
  const context = await browser.newContext();
  await routeStub(context, stub);
  await options.prepare?.(context);
  const requests: Seen[] = [];
  context.on("request", async (request) => {
    requests.push({ url: request.url(), headers: await request.allHeaders() });
  });
  // The tab's BYOK setup, as the settings dialog stores it. Set on the caller
  // origin only.
  if (options.byok !== false) {
    await context.addInitScript(
      ({ key, router, origin }) => {
        if (location.origin !== origin) return;
        sessionStorage.setItem("nsweb-byok-tab-key", key);
        sessionStorage.setItem("nsweb-byok-router", router);
        sessionStorage.setItem("nsweb-byok-model", "stub-model");
      },
      { key: KEY, router: ROUTER, origin: new URL(DOCS).origin },
    );
  }
  const page = await context.newPage();
  page.on("pageerror", (error) =>
    console.log(`  page error: ${error.message}`),
  );
  await page.goto(DOCS);
  await page.waitForFunction(() =>
    Boolean((globalThis as { __nsweb?: unknown }).__nsweb),
  );
  await page.evaluate(() => {
    const g = globalThis as unknown as {
      __nsweb: {
        engine: Record<string, (...args: unknown[]) => Promise<unknown>>;
      };
      __peerSly: string[][];
      __topSly: string[][];
    };
    const engine = g.__nsweb.engine;
    const resolvePeer = engine._resolvePeer.bind(engine);
    g.__peerSly = [];
    g.__topSly = [];
    const runTurn = engine.runTurn.bind(engine);
    engine.runTurn = (text, options) => {
      g.__topSly.push(
        Object.keys(
          (options as { slyData?: object } | undefined)?.slyData ?? {},
        ),
      );
      return runTurn(text, options);
    };
    engine._resolvePeer = (url, chain, request, spans) => {
      const sly =
        (request as { sly_data?: Record<string, unknown> } | undefined)
          ?.sly_data ?? {};
      g.__peerSly.push(Object.keys(sly));
      return resolvePeer(url, chain, request, spans);
    };
  });
  return { context, page, requests };
}

/** ask sends a message and answers each consent card until the turn ends. */
export async function ask(
  page: Page,
  text: string,
  decision: Decision = "allow",
): Promise<string> {
  const before = await page.locator(".ns-msg.bot").count();
  await page.locator(".ns-input").fill(text);
  await page.locator(".ns-send").click();
  // Wait for the turn to start, so a bubble from before it can't end the wait.
  await page
    .waitForFunction(
      () => document.querySelector("[data-turn-active]")?.getAttribute("data-turn-active") === "true",
      undefined,
      { timeout: 5_000 },
    )
    .catch(() => undefined);
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const card = page.locator(
      `.ns-consent .ns-consent-actions button[data-d="${decision}"]`,
    );
    if (await card.count()) await card.first().click();
    const active = await page
      .locator("[data-turn-active]")
      .first()
      .getAttribute("data-turn-active");
    if (
      active === "false" &&
      (await page.locator(".ns-msg.bot").count()) > before
    )
      break;
    await page.waitForTimeout(200);
  }
  const bubbles = await page.locator(".ns-msg.bot").allInnerTexts();
  return bubbles.slice(before).join("\n");
}

/** runProposal clicks the last proposed action and confirms or cancels it. */
export async function runProposal(
  page: Page,
  confirm: boolean,
): Promise<string> {
  const before = await page.locator(".ns-msg.bot").count();
  await page.locator(".ns-w-btn").last().click();
  const choice = confirm ? "Confirm actions" : "Cancel";
  await page.getByRole("button", { name: choice, exact: true }).click();
  if (!confirm) return "";
  await page.waitForFunction(
    (n) => document.querySelectorAll(".ns-msg.bot").length > n,
    before,
  );
  return (await page.locator(".ns-msg.bot").last().innerText()).trim();
}

/** traceNotes returns the runtime's trace events that carry a reason or error. */
export async function traceNotes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const g = globalThis as unknown as {
      __nsweb: { trace: { events: Record<string, unknown>[] } };
    };
    return g.__nsweb.trace.events
      .filter((e) => e.reason || e.error)
      .map((e) => `${String(e.kind)}: ${String(e.reason ?? e.error)}`);
  });
}

/** SlyKeys lists the sly_data keys of each top-level turn and peer request. */
export interface SlyKeys {
  top: string[][];
  peer: string[][];
}

/** slyKeys returns the sly_data keys seen at the top network and at peers. */
export function slyKeys(page: Page): Promise<SlyKeys> {
  return page.evaluate(() => {
    const g = globalThis as unknown as {
      __peerSly: string[][];
      __topSly: string[][];
    };
    return { top: g.__topSly, peer: g.__peerSly };
  });
}
