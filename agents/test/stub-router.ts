// stub-router.ts is a scripted, OpenAI-compatible model router for the e2e
// test. It never calls a real model. It records every request it receives, so
// the test can show where the visitor's key went.
import { createServer, type IncomingMessage, type Server } from "node:http";
import { script, type ChatRequest, type Reply } from "./stub-script.ts";

/** Recorded is one request the router received. */
export interface Recorded {
  path: string;
  authorization: string;
  agent: string;
  body: ChatRequest;
}

/** StubRouter is a running stub and its request log. */
export interface StubRouter {
  server: Server;
  log: Recorded[];
  /** scenario selects the scripted behavior; see stub-script.ts. */
  scenario: { name: string };
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

async function readJson(req: IncomingMessage): Promise<ChatRequest> {
  let text = "";
  for await (const chunk of req) text += String(chunk);
  return JSON.parse(text || "{}") as ChatRequest;
}

function chunk(model: string, delta: object, finish: string | null): string {
  const choice = { index: 0, delta, finish_reason: finish };
  const body = {
    id: "stub",
    object: "chat.completion.chunk",
    created: 0,
    model,
    choices: [choice],
  };
  return `data: ${JSON.stringify(body)}\n\n`;
}

function sse(model: string, reply: Reply): string {
  const usage = { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 };
  const calls = reply.toolCalls.map((call, index) => ({ index, ...call }));
  const delta = calls.length
    ? { role: "assistant", content: null, tool_calls: calls }
    : { role: "assistant", content: reply.content };
  const end = {
    id: "stub",
    object: "chat.completion.chunk",
    created: 0,
    model,
    choices: [],
    usage,
  };
  return (
    chunk(model, delta, null) +
    chunk(model, {}, calls.length ? "tool_calls" : "stop") +
    `data: ${JSON.stringify(end)}\n\ndata: [DONE]\n\n`
  );
}

/** startStubRouter listens on 127.0.0.1:port and serves /v1. */
export function startStubRouter(port: number): Promise<StubRouter> {
  const stub: StubRouter = {
    server: createServer(),
    log: [],
    scenario: { name: "default" },
  };
  stub.server.on("request", async (req, res) => {
    if (req.method === "OPTIONS") return res.writeHead(204, CORS).end();
    const path = new URL(req.url ?? "/", "http://stub").pathname;
    if (path.endsWith("/models")) {
      const data = [{ id: "stub-model", object: "model", owned_by: "stub" }];
      return res
        .writeHead(200, { ...CORS, "Content-Type": "application/json" })
        .end(JSON.stringify({ object: "list", data }));
    }
    // The runtime probes a router's origin for a published mock manifest.
    if (req.method !== "POST") return res.writeHead(404, CORS).end();
    const body = await readJson(req);
    const { agent, reply } = script(body, stub.scenario.name);
    stub.log.push({
      path,
      authorization: String(req.headers.authorization ?? ""),
      agent,
      body,
    });
    if (body.stream) {
      res.writeHead(200, { ...CORS, "Content-Type": "text/event-stream" });
      return res.end(sse(body.model, reply));
    }
    const message = {
      role: "assistant",
      content: reply.content,
      tool_calls: reply.toolCalls.length ? reply.toolCalls : undefined,
    };
    const completion = {
      id: "stub",
      object: "chat.completion",
      created: 0,
      model: body.model,
      choices: [
        {
          index: 0,
          message,
          finish_reason: reply.toolCalls.length ? "tool_calls" : "stop",
        },
      ],
      usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
    };
    res
      .writeHead(200, { ...CORS, "Content-Type": "application/json" })
      .end(JSON.stringify(completion));
  });
  return new Promise((resolve) =>
    stub.server.listen(port, "127.0.0.1", () => resolve(stub)),
  );
}
