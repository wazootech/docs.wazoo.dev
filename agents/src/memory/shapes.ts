// shapes.ts holds the vocabulary and SHACL shapes of the browser-local memory.
import { SHAPES_GRAPH } from "@wazootech/worlds-sdk/shacl";

/** WZ is the namespace of the memory's classes and properties. */
export const WZ = "https://wazoo.dev/ns/agentic-web#";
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
@prefix wz: <${WZ}> .

<${SHAPES_GRAPH}> {
  wz:FactShape a sh:NodeShape ;
    sh:targetClass wz:Fact ;
    sh:property [
      sh:path prov:wasDerivedFrom ; sh:minCount 1 ; sh:maxCount 1 ;
      sh:message "A fact needs exactly one source."
    ] ;
    sh:property [
      sh:path wz:trust ; sh:minCount 1 ; sh:maxCount 1 ;
      sh:in ( "verified" "unverified" ) ;
      sh:message "A fact needs one trust level: verified or unverified."
    ] ;
    sh:property [ sh:path wz:value ; sh:minCount 1 ; sh:maxCount 1 ] .

  wz:ActionShape a sh:NodeShape ;
    sh:targetClass wz:Action ;
    sh:property [
      sh:path wz:usesFact ; sh:minCount 1 ;
      sh:node wz:TrustedFactShape ;
      sh:message "Refused: the fact's source is not verified."
    ] .

  wz:TrustedFactShape a sh:NodeShape ;
    sh:property [ sh:path wz:trust ; sh:hasValue "verified" ] .
}
`;
