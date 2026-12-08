// prompt.ts maps OpenAI chat requests with tools onto a model that has no
// native tool calling, using the Hermes-style tags Qwen2.5 was trained on.

/** ChatMessage is one OpenAI chat message, as nsDeploy sends it. */
export interface ChatMessage {
  role: string;
  content?: string | null | { type: string; text?: string }[];
  tool_calls?: ToolCall[];
}

/** ToolCall is one OpenAI function call. */
export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

/** ChatTool is one function the model may call. */
export interface ChatTool {
  type: string;
  function: { name: string; description?: string; parameters?: unknown };
}

/** ChatRequest is the body of a chat completions request. */
export interface ChatRequest {
  model?: string;
  messages: ChatMessage[];
  tools?: ChatTool[];
  stream?: boolean;
}

/** PlainMessage is a message for a model without tool support. */
export interface PlainMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

/** Parsed is a model's reply split into text and tool calls. */
export interface Parsed {
  content: string;
  toolCalls: ToolCall[];
}

const textOf = (m: ChatMessage): string =>
  typeof m.content === "string"
    ? m.content
    : (m.content ?? []).map((part) => part.text ?? "").join("");

function toolsBlock(tools: ChatTool[]): string {
  if (tools.length === 0) return "";
  const lines = tools.map((t) => JSON.stringify(t.function)).join("\n");
  return `\n\n# Tools\n\nYou may call one or more functions to assist with the user query.\n\nYou are provided with function signatures within <tools></tools> XML tags:\n<tools>\n${lines}\n</tools>\n\nFor each function call, return a json object with function name and arguments within <tool_call></tool_call> XML tags:\n<tool_call>\n{"name": <function-name>, "arguments": <args-json-object>}\n</tool_call>`;
}

function plain(m: ChatMessage): PlainMessage {
  if (m.role === "tool") {
    return { role: "user", content: `<tool_response>\n${textOf(m)}\n</tool_response>` };
  }
  if (m.role === "assistant") {
    const calls = (m.tool_calls ?? []).map((c) => {
      const call = { name: c.function.name, arguments: JSON.parse(c.function.arguments || "{}") };
      return `<tool_call>\n${JSON.stringify(call)}\n</tool_call>`;
    });
    return { role: "assistant", content: [textOf(m), ...calls].filter(Boolean).join("\n") };
  }
  return { role: m.role === "system" ? "system" : "user", content: textOf(m) };
}

/** toPlainMessages folds tools into the system prompt and merges same-role turns. */
export function toPlainMessages(request: ChatRequest): PlainMessage[] {
  const system = request.messages.filter((m) => m.role === "system").map(textOf).join("\n\n");
  const out: PlainMessage[] = [{ role: "system", content: system + toolsBlock(request.tools ?? []) }];
  for (const message of request.messages.filter((m) => m.role !== "system").map(plain)) {
    const last = out[out.length - 1];
    if (last.role === message.role && last.role !== "system") last.content += `\n${message.content}`;
    else out.push(message);
  }
  return out;
}

/** parseReply turns <tool_call> blocks in the model's text into tool calls. */
export function parseReply(text: string): Parsed {
  const toolCalls: ToolCall[] = [];
  const content = text.replace(/<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/g, (block, json: string) => {
    try {
      const call = JSON.parse(json) as { name: string; arguments?: unknown };
      const id = `call_${toolCalls.length}_${Math.random().toString(36).slice(2, 10)}`;
      toolCalls.push({ id, type: "function", function: { name: call.name, arguments: JSON.stringify(call.arguments ?? {}) } });
      return "";
    } catch {
      return block;
    }
  });
  return { content: content.trim(), toolCalls };
}
