// shapes.ts holds the vocabulary and SHACL shapes of the browser-local memory.
import { SHAPES_GRAPH } from "@wazootech/worlds-sdk/shacl";

/** WZ is the namespace of the memory's shapes, and of its older terms. */
export const WZ = "https://wazoo.dev/ns/agentic-web#";
/** WAZOO is the shared Wazoo vocabulary: https://schema.wazoo.dev/. */
export const WAZOO = "https://schema.wazoo.dev/";
/** SCHEMA is the schema.org vocabulary. */
export const SCHEMA = "https://schema.org/";
/** PROV is the W3C provenance namespace. */
export const PROV = "http://www.w3.org/ns/prov#";
/** RDF_TYPE is rdf:type. */
export const RDF_TYPE = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";

/** TRUST_LEVELS are the trust levels a fact can carry. */
export const TRUST_LEVELS = ["verified", "unverified"] as const;
/** TrustLevel is one of TRUST_LEVELS. */
export type TrustLevel = (typeof TRUST_LEVELS)[number];

/**
 * SHAPES_TRIG is stored in the world's shapes graph, so every write is checked
 * against it. A fact needs exactly one source and trust level. An action may
 * use only facts whose trust is "verified": linking an action to any other
 * fact is a new violation, and the write is refused.
 */
export const SHAPES_TRIG = `
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix prov: <${PROV}> .
@prefix schema: <${SCHEMA}> .
@prefix wazoo: <${WAZOO}> .
@prefix wz: <${WZ}> .

<${SHAPES_GRAPH}> {
  wz:FactShape a sh:NodeShape ;
    sh:targetClass schema:Claim ;
    sh:property [
      sh:path prov:wasDerivedFrom ; sh:minCount 1 ; sh:maxCount 1 ;
      sh:message "A fact needs exactly one source."
    ] ;
    sh:property [
      sh:path wazoo:trust ; sh:minCount 1 ; sh:maxCount 1 ;
      sh:in ( "verified" "unverified" ) ;
      sh:message "A fact needs one trust level: verified or unverified."
    ] ;
    sh:property [ sh:path wazoo:object ; sh:minCount 1 ; sh:maxCount 1 ] .

  wz:ActionShape a sh:NodeShape ;
    sh:targetClass schema:Action ;
    sh:property [
      sh:path prov:used ; sh:minCount 1 ;
      sh:node wz:TrustedFactShape ;
      sh:message "Refused: the fact's source is not verified."
    ] .

  wz:TrustedFactShape a sh:NodeShape ;
    sh:property [ sh:path wazoo:trust ; sh:hasValue "verified" ] .
}
`;
