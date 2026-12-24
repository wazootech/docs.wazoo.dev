// old-memory.ts carries facts over from the memory of returning visitors, which
// was stored in its own database with older terms.
import type * as rdfjs from "@rdfjs/types";
import { dataFactory as df } from "@wazootech/sparql-engine";
import { IndexeddbStore } from "@wazootech/worlds-indexeddb/rdfjs-store";
import { SHAPES_GRAPH } from "@wazootech/worlds-sdk/shacl";
import { PROV, RDF_TYPE, SCHEMA, WAZOO, WZ } from "./shapes.ts";

/** OLD_DB_NAME is the database that held the memory in the old terms. */
export const OLD_DB_NAME = "wazoo-docs-memory";

/** NEW_TERMS maps each old class and property to the one that replaced it. */
const NEW_TERMS: Record<string, string> = {
  [`${WZ}Fact`]: `${SCHEMA}Claim`,
  [`${WZ}subject`]: `${SCHEMA}about`,
  [`${WZ}property`]: `${WAZOO}predicate`,
  [`${WZ}value`]: `${WAZOO}object`,
  [`${WZ}trust`]: `${WAZOO}trust`,
  [`${WZ}Action`]: `${SCHEMA}Action`,
  [`${WZ}usesFact`]: `${PROV}used`,
  [`${WZ}purpose`]: `${SCHEMA}description`,
};

/** toNewTerms renames a quad's property and class, and keeps the rest. */
export function toNewTerms(quad: rdfjs.Quad): rdfjs.Quad {
  const rename = (iri: string) => df.namedNode(NEW_TERMS[iri] ?? iri);
  const { subject, predicate, object, graph } = quad;
  return df.quad(
    subject,
    rename(predicate.value),
    predicate.value === RDF_TYPE ? rename(object.value) : object,
    graph,
  ) as rdfjs.Quad;
}

/**
 * readOldMemory returns the old database's facts and actions in the new terms,
 * without its shapes. It never changes that database, so a tab still open on
 * the old page, or a rolled back site, keeps working with its own shapes.
 */
export async function readOldMemory(): Promise<rdfjs.Quad[]> {
  // Opening a database creates it, so look first where the browser allows it.
  const databases = await indexedDB.databases?.();
  if (databases && !databases.some(({ name }) => name === OLD_DB_NAME))
    return [];
  const old = new IndexeddbStore({ dbName: OLD_DB_NAME });
  try {
    const quads = await old.getQuads();
    return quads
      .filter((quad) => quad.graph.value !== SHAPES_GRAPH)
      .map(toNewTerms);
  } finally {
    old.close();
  }
}
