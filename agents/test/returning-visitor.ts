// returning-visitor.ts checks a visitor whose memory was stored in the old
// terms: the facts are still there, and SHACL still refuses an untrusted one.
import assert from "node:assert/strict";
import type { Browser, Page } from "playwright";
import { ask, openSession, runProposal } from "./harness.ts";

const WZ = "https://wazoo.dev/ns/agentic-web#";
const GOOD = "urn:wazoo:fact:old-verified";
const BAD = "urn:wazoo:fact:old-unverified";

/** Term is one term of a stored row, as worlds-sdk's toQuadRecord writes it. */
interface Term {
  /** t is "N" for a named node or "L" for a literal. */
  t: "N" | "L";
  v: string;
  lang?: string;
  dt?: string;
}

/** oldFact returns the row payloads of one fact as the old site stored it. */
function oldFact(iri: string, trust: string): string[] {
  const node = (v: string): Term => ({ t: "N", v });
  const dt = "http://www.w3.org/2001/XMLSchema#string";
  const text = (v: string): Term => ({ t: "L", v, lang: "", dt });
  const terms: [string, Term][] = [
    ["http://www.w3.org/1999/02/22-rdf-syntax-ns#type", node(`${WZ}Fact`)],
    [`${WZ}subject`, text("@wazootech/wiki")],
    [`${WZ}property`, text("validates pages with")],
    [`${WZ}value`, text("SHACL")],
    ["http://www.w3.org/ns/prov#wasDerivedFrom", text("a forum post")],
    [`${WZ}trust`, text(trust)],
  ];
  return terms.map(([p, o]) =>
    JSON.stringify({ s: node(iri), p: node(p), o, g: { t: "D" } }),
  );
}

/** seed writes the old database, as worlds-indexeddb 0.16.3 lays it out. */
function seed(page: Page, payloads: string[]): Promise<void> {
  return page.evaluate(
    (rows) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("wazoo-docs-memory", 5);
        request.onupgradeneeded = () => {
          const quads = request.result.createObjectStore("quads", { keyPath: "key" });
          for (const name of ["skey", "pkey", "okey", "gkey"]) quads.createIndex(name, name);
          rows.forEach((payload, key) => quads.put({ key: String(key), payload }));
        };
        request.onsuccess = () => {
          request.result.close();
          resolve();
        };
        request.onerror = () => reject(request.error);
      }),
    payloads,
  );
}

/** checkReturningVisitor checks that old facts are carried over and checked. */
export async function checkReturningVisitor(browser: Browser): Promise<void> {
  const { page, context } = await openSession(browser);
  await seed(page, [...oldFact(GOOD, "verified"), ...oldFact(BAD, "unverified")]);
  const run = async (text: string) => {
    await ask(page, text);
    return runProposal(page, true);
  };
  const rows = await run("What is in memory?");
  assert.ok(rows.includes(GOOD) && rows.includes(BAD), "both old facts are found");
  assert.match(await run(`Check ${BAD}`), /"actionable": false/);
  assert.match(await run(`Act on ${BAD}`), /SHACL refused/, "old untrusted fact refused");
  assert.match(await run(`Act on ${GOOD}`), /act_on_fact: succeeded/);
  await context.close();
}
