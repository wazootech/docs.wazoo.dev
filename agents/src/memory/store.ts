// store.ts opens the browser-local memory: an IndexedDB world with SPARQL and
// SHACL-checked writes, built from Wazoo's own npm packages.
import type * as rdfjs from "@rdfjs/types";
import {
  dataFactory,
  parseTurtleQuads,
  WazooSparqlEngine,
  type SparqlResponse,
} from "@wazootech/sparql-engine";
import { SparqlParser } from "@wazootech/sparql-engine/parser";
import { IndexeddbStore } from "@wazootech/worlds-indexeddb/rdfjs-store";
import {
  createRdfjsShaclSource,
  SHAPES_GRAPH,
  ShaclViolationError,
  validateWrite,
} from "@wazootech/worlds-sdk/shacl";
import { readOldMemory } from "./old-memory.ts";
import { SHAPES_TRIG } from "./shapes.ts";

/** Memory is an open world: its store and a SPARQL engine over it. */
export interface Memory {
  store: IndexeddbStore;
  engine: WazooSparqlEngine;
}

/** Violation is one SHACL violation, as the shacl module reports it. */
export type Violation = ShaclViolationError["violations"][number];

/** DB_NAME is the IndexedDB database that holds the memory. */
export const DB_NAME = "wazoo-docs-memory-2";

let opened: Promise<Memory> | undefined;

/** openMemory opens the memory once per page, with its shapes and any old facts. */
export function openMemory(): Promise<Memory> {
  opened ??= open();
  return opened;
}

async function open(): Promise<Memory> {
  const store = new IndexeddbStore({ dbName: DB_NAME });
  const engine = new WazooSparqlEngine({
    store,
    createTransaction: () => store.createTransaction(),
  });
  const shapesGraph = dataFactory.namedNode(SHAPES_GRAPH);
  // Copying again changes nothing, and brings in what an old tab wrote since.
  const insertions = await readOldMemory();
  if ((await store.countQuads(null, null, null, shapesGraph)) === 0)
    insertions.push(...(parseTurtleQuads(SHAPES_TRIG) as rdfjs.Quad[]));
  if (insertions.length > 0)
    await store.applyPatch({ insertions, deletions: [] });
  return { store, engine };
}

/** findViolations returns what inserting these quads would break, if anything. */
export async function findViolations(
  memory: Memory,
  insertions: rdfjs.Quad[],
): Promise<Violation[]> {
  try {
    await validateWrite({
      patch: { insertions, deletions: [] },
      source: createRdfjsShaclSource(memory.store),
    });
    return [];
  } catch (error) {
    if (error instanceof ShaclViolationError) return error.violations;
    throw error;
  }
}

/** commit validates quads against the shapes and stores them, or throws. */
export async function commit(
  memory: Memory,
  insertions: rdfjs.Quad[],
): Promise<void> {
  const violations = await findViolations(memory, insertions);
  if (violations.length > 0) {
    throw new Error(violations.map((v) => v.message).join(" "));
  }
  await memory.store.applyPatch({ insertions, deletions: [] });
}

/** hasSubject reports whether the memory holds any fact about this IRI. */
export async function hasSubject(
  memory: Memory,
  iri: string,
): Promise<boolean> {
  return (await memory.store.countQuads(dataFactory.namedNode(iri))) > 0;
}

/** selectOnly runs a read-only SPARQL query and refuses updates. */
export async function selectOnly(
  memory: Memory,
  query: string,
): Promise<SparqlResponse> {
  if (new SparqlParser().parse(query).type !== "query") {
    throw new Error("query_memory runs read-only queries; this is an update.");
  }
  return memory.engine.execute({ query, maxRows: 500, timeoutMs: 5000 });
}
