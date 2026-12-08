// router.ts is the site's default LLM router: an OpenAI-compatible endpoint
// that exists only inside the page. It wraps fetch before nsDeploy boots, so
// requests to <site>/webllm/v1 run on WebLLM in this browser and never reach
// the network. index.html loads it before the runtime.
import { CONSENT_ITEM, MODEL_ID } from "./config.ts";
import { loadEngine, startedEngine } from "./engine.ts";
import { parseReply, toPlainMessages, type ChatRequest, type Parsed } from "./prompt.ts";
import { ROUTER_BASE, usingDefaultModel } from "./session.ts";

export { mountPanel } from "./panel.ts";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function sse(model: string, reply: Parsed): Response {
  const calls = reply.toolCalls.map((call, index) => ({ index, ...call }));
  const delta = calls.length
    ? { role: "assistant", content: null, tool_calls: calls }
    : { role: "assistant", content: reply.content };
  const chunk = (d: object, finish: string | null) =>
    `data: ${JSON.stringify({ id: "webllm", object: "chat.completion.chunk", created: 0, model, choices: [{ index: 0, delta: d, finish_reason: finish }] })}\n\n`;
  const body = chunk(delta, null) + chunk({}, calls.length ? "tool_calls" : "stop") + "data: [DONE]\n\n";
  return new Response(body, { headers: { "Content-Type": "text/event-stream" } });
}

async function complete(request: ChatRequest): Promise<Response> {
  const engine = startedEngine();
  if (!engine) {
    return json(503, { error: { message: "The in-browser model isn't loaded. Select Download and use above the chat, or use your own key in AI model settings." } });
  }
  const result = await (await engine).chat.completions.create({
    messages: toPlainMessages(request),
    temperature: 0.2,
    max_tokens: 1024,
  });
  const reply = parseReply(result.choices[0]?.message.content ?? "");
  if (request.stream) return sse(MODEL_ID, reply);
  const message = { role: "assistant", content: reply.content, tool_calls: reply.toolCalls.length ? reply.toolCalls : undefined };
  const finish = reply.toolCalls.length ? "tool_calls" : "stop";
  return json(200, { id: "webllm", object: "chat.completion", created: 0, model: MODEL_ID, choices: [{ index: 0, message, finish_reason: finish }] });
}

async function route(url: URL, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (url.pathname.endsWith("/models")) {
    return json(200, { object: "list", data: [{ id: MODEL_ID, object: "model", owned_by: "webllm" }] });
  }
  if (!url.pathname.endsWith("/chat/completions")) return json(404, { error: { message: "Not found" } });
  const text = init?.body != null ? String(init.body) : await (input as Request).text();
  try {
    return await complete(JSON.parse(text) as ChatRequest);
  } catch (error) {
    return json(500, { error: { message: `In-browser model error: ${String(error)}` } });
  }
}

const network = globalThis.fetch.bind(globalThis);
globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const raw = input instanceof Request ? input.url : String(input);
  const url = new URL(raw, location.href);
  return url.href.startsWith(`${ROUTER_BASE}/`) ? route(url, input, init) : network(input, init);
};

// A visitor who agreed in this tab gets the model back after a reload, from
// the browser's cache.
if (sessionStorage.getItem(CONSENT_ITEM) === MODEL_ID && usingDefaultModel()) {
  void loadEngine(import.meta.url);
}
