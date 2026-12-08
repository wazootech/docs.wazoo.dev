// default-model.ts bundles the in-browser model router and publishes it as the
// docs site's default router, with the visitor's own key as the alternative.
import { build } from "esbuild";
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MODEL_ID } from "../src/webllm/config.ts";

/** bundleDefaultModel writes router.js and web-llm.js into outDir. */
export async function bundleDefaultModel(root: string, outDir: string): Promise<void> {
  const common = { bundle: true, format: "esm", platform: "browser", target: "es2022", minify: true } as const;
  await build({ ...common, entryPoints: [join(root, "src", "webllm", "router.ts")], outfile: join(outDir, "router.js") });
  // web-llm.js is imported only after the visitor agrees to the download.
  await build({
    ...common,
    stdin: { contents: 'export * from "@mlc-ai/web-llm";', resolveDir: root, loader: "js" },
    outfile: join(outDir, "web-llm.js"),
  });
}

/** Router is the manifest's llm_router entry. */
interface Router {
  base_url: string;
  mock: boolean;
  byok_router?: string;
  [field: string]: unknown;
}

/**
 * installDefaultModel copies the router into webroot/webllm/, loads it before
 * the nsDeploy runtime so it can serve requests to webllm/v1, and publishes it
 * in the manifest as the default router and model.
 */
export function installDefaultModel(webroot: string, siteUrl: string, bundleDir: string): void {
  cpSync(bundleDir, join(webroot, "webllm"), { recursive: true });
  const indexPath = join(webroot, "index.html");
  const html = readFileSync(indexPath, "utf8");
  const tag = '<script type="module" src="./webllm/router.js"></script>\n';
  writeFileSync(indexPath, html.replace(/(\s*)<script type="module">/, `$1${tag}$1<script type="module">`));
  const manifestPath = join(webroot, "agent-manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { llm_router?: Router };
  manifest.llm_router = {
    base_url: `${siteUrl.replace(/\/$/, "")}/webllm/v1`,
    mock: false,
    model: MODEL_ID,
    runtime: "webllm",
    note: "The default router runs in the visitor's browser with WebLLM after the visitor agrees to download the model. Set your own router and key in AI model settings instead.",
    byok_router: manifest.llm_router?.byok_router ?? "https://api.openai.com/v1",
  };
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}
