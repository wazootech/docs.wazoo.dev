// shapes.ts checks that each SHACL shape still rejects bad data. A shape whose
// target class nothing uses would let every write through.
import assert from "node:assert/strict";
import type * as rdfjs from "@rdfjs/types";
import { parseTurtleQuads } from "@wazootech/sparql-engine";
import { MemoryStore } from "@wazootech/sparql-engine/store";
import {
  createRdfjsShaclSource,
  ShaclViolationError,
  validateWrite,
} from "@wazootech/worlds-sdk/shacl";
import { actionQuads, factQuads, type FactInput } from "../src/memory/facts.ts";
import { PROV, SHAPES_TRIG, WAZOO, type TrustLevel } from "../src/memory/shapes.ts";

const fact = (trust: string): FactInput => ({
  subject: "@wazootech/wiki",
  property: "validates pages with",
  value: "SHACL",
  source: "https://wiki.wazoo.dev",
  trust: trust as TrustLevel,
});

/** checkShapes writes good and bad facts and actions, and expects each verdict. */
export async function checkShapes(): Promise<void> {
  const store = new MemoryStore();
  const add = (quads: rdfjs.Quad[]) => quads.forEach((quad) => store.addQuad(quad as never));
  add(parseTurtleQuads(SHAPES_TRIG) as rdfjs.Quad[]);
  add(factQuads("urn:good", fact("verified")));
  add(factQuads("urn:bad", fact("unverified")));
  const passes = async (insertions: rdfjs.Quad[]) => {
    const source = createRdfjsShaclSource(store as never);
    try {
      await validateWrite({ patch: { insertions, deletions: [] }, source });
      return true;
    } catch (error) {
      if (error instanceof ShaclViolationError) return false;
      throw error;
    }
  };
  const without = (quads: rdfjs.Quad[], iri: string) =>
    quads.filter((quad) => quad.predicate.value !== iri);
  const good = factQuads("urn:new", fact("verified"));
  const act = (factId: string) => actionQuads("urn:act", { factId, purpose: "cite it" });

  assert.ok(await passes(good), "a complete fact passes");
  for (const iri of [`${PROV}wasDerivedFrom`, `${WAZOO}trust`, `${WAZOO}object`])
    assert.ok(!(await passes(without(good, iri))), `a fact without ${iri} is refused`);
  assert.ok(!(await passes(factQuads("urn:new", fact("maybe")))), "an unknown trust level is refused");
  assert.ok(await passes(act("urn:good")), "an action on a verified fact passes");
  assert.ok(!(await passes(act("urn:bad"))), "an action on an unverified fact is refused");
  assert.ok(!(await passes(act("urn:missing"))), "an action on an unknown fact is refused");
  assert.ok(!(await passes(without(act("urn:good"), `${PROV}used`))), "an action without a fact is refused");
}
