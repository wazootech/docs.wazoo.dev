// stub-router.ts is a scripted model router for the e2e test. The browser
// reaches it through Playwright routes, so it needs no port and works against
// local and live sites alike. It never calls a real model, and it records
// every request so the test can show where the visitor's key went.
import type { BrowserContext } from "playwright";
import { script, type ChatRequest, type Reply } from "./stub-script.ts";
import { fromPrompt, toPromptReply, type PromptRequest } from "./stub-webllm.ts";

/** STUB_ORIGIN is the stub's made-up origin; only Playwright routes reach it. */
export const STUB_ORIGIN = "https://stub-router.test";

/** Recorded is one request the router received. */
export interface Recorded {
  path: string;
  authorization: string;
  agent: string;
  body: ChatRequest;
}

/** StubRouter is the stub's request log and current scenario. */
export interface StubRouter {
  log: Recorded[];
  /** scenario selects the scripted behavior; see stub-script.ts. */
  scenario: { name: string };
}

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };

function sse(model: string, reply: Reply): string {
  const calls = reply.toolCalls.map((call, index) => ({ index, ...call }));
  const delta = calls.length
    ? { role: "assistant", content: null, tool_calls: calls }
    : { role: "assistant", content: reply.content };
  const chunk = (d: object, finish: string | null) =>
    `data: ${JSON.stringify({ id: "stub", object: "chat.completion.chunk", created: 0, model, choices: [{ index: 0, delta: d, finish_reason: finish }] })}\n\n`;
  return chunk(delta, null) + chunk({}, calls.length ? "tool_calls" : "stop") + "data: [DONE]\n\n";
}

/** createStub returns an empty stub router. */
export function createStub(): StubRouter {
  return { log: [], scenario: { name: "default" } };
}

/** routeStub answers the browser's requests to STUB_ORIGIN from the stub. */
export async function routeStub(context: BrowserContext, stub: StubRouter): Promise<void> {
  await context.route(`${STUB_ORIGIN}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    if (path.endsWith("/models")) {
      return route.fulfill({ headers: CORS, json: { object: "list", data: [{ id: "stub-model", object: "model" }] } });
    }
    if (request.method() !== "POST") return route.fulfill({ status: 404, headers: CORS });
    const authorization = (await request.allHeaders()).authorization ?? "";
    if (path === "/webllm") {
      // The fake web-llm.js module sends the in-browser router's prompt here.
      const body = fromPrompt(request.postDataJSON() as PromptRequest);
      const { agent, reply } = script(body, stub.scenario.name);
      stub.log.push({ path, authorization, agent, body });
      return route.fulfill({ headers: CORS, json: toPromptReply(reply) });
    }
    const body = request.postDataJSON() as ChatRequest;
    const { agent, reply } = script(body, stub.scenario.name);
    stub.log.push({ path, authorization, agent, body });
    if (body.stream) {
      return route.fulfill({ headers: { ...CORS, "Content-Type": "text/event-stream" }, body: sse(body.model, reply) });
    }
    const message = { role: "assistant", content: reply.content, tool_calls: reply.toolCalls.length ? reply.toolCalls : undefined };
    const finish = reply.toolCalls.length ? "tool_calls" : "stop";
    return route.fulfill({ headers: CORS, json: { id: "stub", object: "chat.completion", created: 0, model: body.model, choices: [{ index: 0, message, finish_reason: finish }] } });
  });
}
