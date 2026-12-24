// facts.ts turns a fact or an action on a fact into the quads that store it.
import type * as rdfjs from "@rdfjs/types";
import { dataFactory as df } from "@wazootech/sparql-engine";
import { PROV, RDF_TYPE, SCHEMA, WAZOO, type TrustLevel } from "./shapes.ts";

/** FactInput is a fact as the visitor states it, with its provenance. */
export interface FactInput {
  subject: string;
  property: string;
  value: string;
  /** source is where the fact came from: a URL or a name. */
  source: string;
  trust: TrustLevel;
}

/** ActionInput names a stored fact and what it would be used for. */
export interface ActionInput {
  factId: string;
  purpose: string;
}

/** factIri is the IRI of the fact stored by one confirmed request. */
export function factIri(requestId: string): string {
  return `urn:wazoo:fact:${requestId}`;
}

/** actionIri is the IRI of the action recorded by one confirmed request. */
export function actionIri(requestId: string): string {
  return `urn:wazoo:action:${requestId}`;
}

function sourceTerm(source: string): rdfjs.NamedNode | rdfjs.Literal {
  return /^https?:\/\//.test(source)
    ? df.namedNode(source)
    : df.literal(source);
}

/** factQuads describes a fact node with its source and trust level. */
export function factQuads(iri: string, fact: FactInput): rdfjs.Quad[] {
  const node = df.namedNode(iri);
  const quad = (p: string, o: rdfjs.Quad_Object) =>
    df.quad(node, df.namedNode(p), o) as rdfjs.Quad;
  return [
    quad(RDF_TYPE, df.namedNode(`${SCHEMA}Claim`)),
    quad(`${SCHEMA}about`, df.literal(fact.subject)),
    quad(`${WAZOO}predicate`, df.literal(fact.property)),
    quad(`${WAZOO}object`, df.literal(fact.value)),
    quad(`${PROV}wasDerivedFrom`, sourceTerm(fact.source)),
    quad(`${WAZOO}trust`, df.literal(fact.trust)),
  ];
}

/** actionQuads records that an action uses a fact, for a stated purpose. */
export function actionQuads(iri: string, action: ActionInput): rdfjs.Quad[] {
  const node = df.namedNode(iri);
  return [
    df.quad(node, df.namedNode(RDF_TYPE), df.namedNode(`${SCHEMA}Action`)),
    df.quad(node, df.namedNode(`${PROV}used`), df.namedNode(action.factId)),
    df.quad(node, df.namedNode(`${SCHEMA}description`), df.literal(action.purpose)),
  ] as rdfjs.Quad[];
}
