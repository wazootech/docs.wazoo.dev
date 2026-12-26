// stub-script.ts decides what the stub model "says". It recognizes the calling
// agent by its instructions and follows a fixed script per test scenario.

/** ChatMessage is one OpenAI chat message. */
export interface ChatMessage {
  role: string;
  content: string | null | { type: string; text?: string }[];
}

/** ChatTool is one function the agent may call. */
export interface ChatTool {
  function: {
    name: string;
    parameters?: { properties?: Record<string, unknown>; required?: string[] };
  };
}

/** ChatRequest is the body of a chat completions request. */
export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  tools?: ChatTool[];
  stream?: boolean;
}

/** ToolCall is a function call the stub asks the runtime to make. */
export interface ToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
}

/** Reply is the stub's answer: text, or tool calls. */
export interface Reply {
  content: string;
  toolCalls: ToolCall[];
}

/** CatalogEntry is one browser action listed in the agent's instructions. */
interface CatalogEntry {
  ref: string;
  name: string;
}

const textOf = (m: ChatMessage): string =>
  typeof m.content === "string"
    ? m.content
    : (m.content ?? []).map((part) => part.text ?? "").join("");

const say = (content: string): Reply => ({ content, toolCalls: [] });

function call(tool: ChatTool, text: string, n = 0): ToolCall {
  const params = tool.function.parameters;
  const arg = params?.required?.[0] ?? Object.keys(params?.properties ?? {})[0];
  const args = arg ? { [arg]: text } : {};
  return {
    id: `call_${n}`,
    type: "function",
    function: { name: tool.function.name, arguments: JSON.stringify(args) },
  };
}

function catalog(system: string): CatalogEntry[] {
  const marker =
    "CRUSE browser actions (proposals only; these are NOT tool calls):\n";
  const line = system.split(marker)[1]?.split("\n")[0];
  return line ? (JSON.parse(line) as CatalogEntry[]) : [];
}

function propose(
  system: string,
  name: string,
  args: Record<string, string>,
): Reply {
  const entry = catalog(system).find((e) => e.name === name);
  if (!entry) return say(`No ${name} action is registered.`);
  const component = {
    kind: "action",
    id: name,
    label: name,
    action: entry.ref,
    arguments: args,
  };
  const ui = JSON.stringify({ version: 1, components: [component] });
  return say(`Review this proposal.\n\`\`\`cruse-ui\n${ui}\n\`\`\``);
}

function memoryKeeper(system: string, text: string): Reply {
  const fact = /urn:wazoo:fact:[\w:-]+/.exec(text)?.[0] ?? "";
  if (/\bact on\b/i.test(text))
    return propose(system, "act_on_fact", {
      factId: fact,
      purpose: "cite it in an answer",
    });
  if (/\bcheck\b/i.test(text))
    return propose(system, "check_fact", { factId: fact });
  if (/\bremember\b/i.test(text)) {
    const verified = !/unverified/i.test(text);
    return propose(system, "remember_fact", {
      subject: "@wazootech/wiki",
      property: "validates pages with",
      value: "SHACL",
      source: verified ? "https://wiki.wazoo.dev" : "a forum post",
      trust: verified ? "verified" : "unverified",
    });
  }
  return propose(system, "query_memory", {
    sparql:
      "PREFIX schema: <https://schema.org/> PREFIX wazoo: <https://schema.wazoo.dev/> SELECT ?fact ?trust WHERE { ?fact a schema:Claim ; wazoo:trust ?trust }",
  });
}

function guide(
  tools: ChatTool[],
  text: string,
  results: string[],
  scenario: string,
): Reply {
  if (results.length) {
    const block = results.find((r) => r.includes("```cruse-ui"));
    return say(block ?? `The glossary says: ${results.join(" ")}`);
  }
  const memory = tools.find((t) => t.function.name.includes("memory_keeper"));
  const glossary = tools.find((t) => t !== memory);
  if (memory && /remember|memory|check|act on/i.test(text))
    return { content: "", toolCalls: [call(memory, text)] };
  if (glossary && /mean|define|glossary/i.test(text)) {
    const count = scenario === "budget" ? 4 : 1;
    const calls = Array.from({ length: count }, (_, n) =>
      call(glossary, `Define world (${n + 1})`, n),
    );
    return { content: "", toolCalls: calls };
  }
  return say(
    "@wazootech/sparql-engine runs SPARQL 1.1 and 1.2 queries over RDF data, in the browser too.",
  );
}

function glossaryAgent(
  tools: ChatTool[],
  results: string[],
  scenario: string,
): Reply {
  if (results.length) return say(`From the docs: ${results.join(" ")}`);
  const back = tools.find((t) => t.function.name.includes("wazoo_docs"));
  if (scenario === "cycle" && back)
    return { content: "", toolCalls: [call(back, "Explain worlds in depth")] };
  return say(
    "A world is a knowledge graph that holds one agent's or app's facts as RDF.",
  );
}

/** script returns the calling agent's name and the stub's reply. */
export function script(
  body: ChatRequest,
  scenario: string,
): { agent: string; reply: Reply } {
  if (!Array.isArray(body.messages))
    return { agent: "unknown", reply: say("ok") };
  const system = body.messages
    .filter((m) => m.role === "system")
    .map(textOf)
    .join("\n");
  const lastUser = body.messages.map((m) => m.role).lastIndexOf("user");
  const text = lastUser >= 0 ? textOf(body.messages[lastUser]) : "";
  const results = body.messages
    .slice(lastUser + 1)
    .filter((m) => m.role === "tool")
    .map(textOf);
  const tools = body.tools ?? [];
  if (system.includes("You are the guide on docs.wazoo.dev"))
    return { agent: "guide", reply: guide(tools, text, results, scenario) };
  if (system.includes("You keep a memory of facts"))
    return { agent: "memory_keeper", reply: memoryKeeper(system, text) };
  if (system.includes("Define the Wazoo term"))
    return {
      agent: "glossary",
      reply: glossaryAgent(tools, results, scenario),
    };
  return { agent: "unknown", reply: say("I am a stub model.") };
}
