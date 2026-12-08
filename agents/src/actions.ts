// actions.ts registers the memory_keeper's browser actions with nsDeploy. The
// runtime validates each proposal and asks the visitor before it runs one; a
// handler throws to fail closed, and nothing is written when it does.
import {
  actionIri,
  actionQuads,
  factIri,
  factQuads,
  type ActionInput,
  type FactInput,
} from "./memory/facts.ts";
import { TRUST_LEVELS } from "./memory/shapes.ts";
import {
  commit,
  findViolations,
  hasSubject,
  openMemory,
  selectOnly,
} from "./memory/store.ts";
import type { ActionRegistry } from "./runtime-types.ts";

const text = (description: string, maxLength = 500) => ({
  type: "string",
  description,
  minLength: 1,
  maxLength,
});

const factId = text("The fact's ID, such as urn:wazoo:fact:...", 200);

/** QueryInput is a read-only SPARQL query over the memory. */
interface QueryInput {
  sparql: string;
}

/** CheckInput names the fact to check. */
interface CheckInput {
  factId: string;
}

async function remember(fact: FactInput, requestId: string) {
  const memory = await openMemory();
  const id = factIri(requestId);
  if (!(await hasSubject(memory, id)))
    await commit(memory, factQuads(id, fact));
  return { stored: true, factId: id, trust: fact.trust, source: fact.source };
}

async function check({ factId }: CheckInput) {
  const memory = await openMemory();
  const violations = await findViolations(
    memory,
    actionQuads("urn:wazoo:action:check", { factId, purpose: "check" }),
  );
  return { factId, actionable: violations.length === 0, violations };
}

async function act(action: ActionInput, requestId: string) {
  const memory = await openMemory();
  const id = actionIri(requestId);
  const quads = actionQuads(id, action);
  const violations = await findViolations(memory, quads);
  if (violations.length > 0) {
    const reasons = violations.map((v) => v.message).join(" ");
    throw new Error(
      `SHACL refused ${action.factId}; nothing was written. ${reasons}`,
    );
  }
  if (!(await hasSubject(memory, id))) await commit(memory, quads);
  return {
    acted: true,
    actionId: id,
    factId: action.factId,
    purpose: action.purpose,
  };
}

/** registerActions is the export nsDeploy calls to load this site's actions. */
export function registerActions(actions: ActionRegistry): void {
  actions.register<FactInput>({
    name: "remember_fact",
    description:
      "Store a fact in this browser with its source and trust level.",
    effect: "write",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: {
        subject: text("What the fact is about, such as @wazootech/wiki."),
        property: text("The property, such as validates pages with."),
        value: text("The value, such as SHACL."),
        source: text("Where the fact came from: a URL or a name."),
        trust: { type: "string", title: "Trust", enum: [...TRUST_LEVELS] },
      },
      required: ["subject", "property", "value", "source", "trust"],
    },
    execute: (fact, { requestId }) => remember(fact, requestId),
  });
  actions.register<QueryInput>({
    name: "query_memory",
    description:
      "Run a read-only SPARQL SELECT or ASK query over this browser's memory.",
    effect: "read",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: { sparql: text("A SPARQL SELECT or ASK query.", 4000) },
      required: ["sparql"],
    },
    execute: async ({ sparql }) => selectOnly(await openMemory(), sparql),
  });
  actions.register<CheckInput>({
    name: "check_fact",
    description:
      "Check with SHACL whether a stored fact's source allows acting on it.",
    effect: "read",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: { factId },
      required: ["factId"],
    },
    execute: (input) => check(input),
  });
  actions.register<ActionInput>({
    name: "act_on_fact",
    description:
      "Record an action that uses a fact. Refused unless SHACL finds the fact's source verified.",
    effect: "write",
    availability: "local-only",
    inputSchema: {
      type: "object",
      properties: { factId, purpose: text("What the fact will be used for.") },
      required: ["factId", "purpose"],
    },
    execute: (input, { requestId }) => act(input, requestId),
  });
}
