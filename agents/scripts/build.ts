// build.ts builds both agent sites into dist/:
//   dist/docs/  the wazoo_docs network and the default in-browser model,
//               served at agentic.wazoo.dev
//   dist/peer/  the wazoo_glossary network on a second origin, glossary.wazoo.dev
// DOCS_SITE_URL and PEER_SITE_URL are the public webroots. Their path becomes
// the folder inside dist/<site>/. The defaults are the local wrangler dev
// ports the e2e test uses; production is
//   DOCS_SITE_URL=https://agentic.wazoo.dev PEER_SITE_URL=https://glossary.wazoo.dev
import { build } from "esbuild";
import { mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bundleDefaultModel, installDefaultModel } from "./default-model.ts";
import { ensureNsdeploy, staticBundle } from "./nsdeploy.ts";
import { finalize } from "./publish.ts";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const docsUrl = (process.env.DOCS_SITE_URL ?? "http://127.0.0.1:8791").replace(/\/$/, "");
const peerUrl = (process.env.PEER_SITE_URL ?? "http://localhost:8792").replace(/\/$/, "");
const prefixOf = (url: string) => new URL(url).pathname.replace(/^\/|\/$/g, "");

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
const webllm = join(root, "build", "webllm");
await bundleDefaultModel(root, webllm);

const cache = join(root, ".cache");
mkdirSync(cache, { recursive: true });
const checkout = ensureNsdeploy(cache);

rmSync(join(root, "dist"), { recursive: true, force: true });
const peerRoot = join(root, "dist", "peer", prefixOf(peerUrl));
const docsRoot = join(root, "dist", "docs", prefixOf(docsUrl));
staticBundle(checkout, {
  hocon: join(root, "networks", "wazoo_glossary.hocon"),
  siteDir: join(root, "sites", "wazoo_glossary"),
  out: peerRoot,
  siteUrl: peerUrl,
  links: { wazoo_docs: `${docsUrl}/wazoo_docs` },
});
staticBundle(checkout, {
  hocon: join(root, "networks", "wazoo_docs.hocon"),
  siteDir: join(root, "sites", "wazoo_docs"),
  out: docsRoot,
  siteUrl: docsUrl,
  links: { wazoo_glossary: `${peerUrl}/wazoo_glossary` },
  actions,
});
installDefaultModel(docsRoot, docsUrl, webllm);
finalize(join(root, "dist", "peer"), prefixOf(peerUrl));
finalize(join(root, "dist", "docs"), prefixOf(docsUrl));
console.log(`Built ${docsUrl} and ${peerUrl} into dist/.`);
