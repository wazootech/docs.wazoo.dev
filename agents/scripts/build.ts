// build.ts builds both agent sites into dist/:
//   dist/docs/agents/  the wazoo_docs network, served at docs.wazoo.dev/agents
//   dist/peer/agents/  the wazoo_glossary network, served from a second origin
// Set DOCS_SITE_URL and PEER_SITE_URL to the public webroots; the defaults are
// the local wrangler dev ports used by the e2e test.
import { build } from "esbuild";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ensureNsdeploy, staticBundle } from "./nsdeploy.ts";
import { finalize } from "./publish.ts";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const docsUrl = process.env.DOCS_SITE_URL ?? "http://127.0.0.1:8791/agents";
const peerUrl = process.env.PEER_SITE_URL ?? "http://localhost:8792/agents";
const prefix = "agents";

const actions = join(root, "build", "actions.js");
await build({
  entryPoints: [join(root, "src", "actions.ts")],
  outfile: actions,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  // @wazootech/worlds-sdk/shacl imports node:events; the events package is
  // its browser build.
  alias: { "node:events": "events" },
});

const cache = join(root, ".cache");
mkdirSync(cache, { recursive: true });
const checkout = ensureNsdeploy(cache);

rmSync(join(root, "dist"), { recursive: true, force: true });
staticBundle(checkout, {
  hocon: join(root, "networks", "wazoo_glossary.hocon"),
  siteDir: join(root, "sites", "wazoo_glossary"),
  out: join(root, "dist", "peer", prefix),
  siteUrl: peerUrl,
  links: { wazoo_docs: `${docsUrl}/wazoo_docs` },
});
staticBundle(checkout, {
  hocon: join(root, "networks", "wazoo_docs.hocon"),
  siteDir: join(root, "sites", "wazoo_docs"),
  out: join(root, "dist", "docs", prefix),
  siteUrl: docsUrl,
  links: { wazoo_glossary: `${peerUrl}/wazoo_glossary` },
  actions,
});
finalize(join(root, "dist", "peer"), prefix);
finalize(join(root, "dist", "docs"), prefix);
console.log(`Built ${docsUrl} and ${peerUrl} into dist/.`);
