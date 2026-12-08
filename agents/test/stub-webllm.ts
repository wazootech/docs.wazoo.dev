// stub-webllm.ts stands in for WebLLM in the e2e test, so no model weights are
// downloaded. FAKE_WEBLLM replaces web-llm.js; it sends the prompt that the
// in-browser router built to the stub, which translates it back to an OpenAI
// request for stub-script.ts and answers in the model's <tool_call> format.
import type { ChatMessage, ChatRequest, ChatTool, Reply } from "./stub-script.ts";

/** PromptRequest is what the in-browser router sends the model. */
export interface PromptRequest {
  messages: { role: string; content: string }[];
}

/** FAKE_WEBLLM is a web-llm.js module whose engine answers from the stub. */
export const FAKE_WEBLLM = `
export async function CreateMLCEngine(modelId, config) {
  config.initProgressCallback?.({ text: "Test model " + modelId + " loaded (stub, no download).", progress: 1 });
  const create = async (request) => {
    const response = await fetch("https://stub-router.test/webllm", { method: "POST", body: JSON.stringify(request) });
    return response.json();
  };
  return { chat: { completions: { create } } };
}
`;

/** FLAKY_WEBLLM fails its first load as a dropped download does, then loads. */
export const FLAKY_WEBLLM = `
${FAKE_WEBLLM.replace("export async function CreateMLCEngine", "async function load")}
export async function CreateMLCEngine(modelId, config) {
  if (!sessionStorage.getItem("flaky-webllm-failed")) {
    sessionStorage.setItem("flaky-webllm-failed", "1");
    throw new TypeError("Failed to fetch");
  }
  return load(modelId, config);
}
`;

const TOOLS =/<tools>\n([\s\S]*?)\n<\/tools>/;
const RESPONSE = /^<tool_response>\n([\s\S]*)\n<\/tool_response>$/;

/** fromPrompt rebuilds the OpenAI request the router translated. */
export function fromPrompt(prompt: PromptRequest): ChatRequest {
  const system = prompt.messages[0]?.content ?? "";
  const tools: ChatTool[] = (TOOLS.exec(system)?.[1] ?? "")
    .split("\n")
    .filter(Boolean)
    .map((line) => ({ function: JSON.parse(line) as ChatTool["function"] }));
  const messages: ChatMessage[] = prompt.messages.map((m) => {
    const response = RESPONSE.exec(m.content);
    return response ? { role: "tool", content: response[1] } : m;
  });
  return { model: "webllm", messages, tools };
}

/** toPromptReply answers as the model would: text with <tool_call> blocks. */
export function toPromptReply(reply: Reply): { choices: { message: { content: string } }[] } {
  const calls = reply.toolCalls.map((call) => {
    const body = { name: call.function.name, arguments: JSON.parse(call.function.arguments) as unknown };
    return `<tool_call>\n${JSON.stringify(body)}\n</tool_call>`;
  });
  return { choices: [{ message: { content: [reply.content, ...calls].filter(Boolean).join("\n") } }] };
}
