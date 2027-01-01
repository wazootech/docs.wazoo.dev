// nsdeploy.ts checks out the nsDeploy reference runtime at a pinned commit,
// builds it once, and runs its static-bundle generator.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** NSDEPLOY_REPO is the reference runtime's repository (Apache-2.0). */
const NSDEPLOY_REPO = "https://github.com/cognizant-ai-lab/nsdeploy";
/** NSDEPLOY_COMMIT pins the runtime; bump it deliberately and rebuild. */
export const NSDEPLOY_COMMIT = "2d924a515cbee7ff35619331200c09ff68fa19d9";

/** BundleRequest describes one static agent site to generate. */
export interface BundleRequest {
  hocon: string;
  siteDir: string;
  out: string;
  /** siteUrl is the public webroot, such as https://agentic.wazoo.dev. */
  siteUrl: string;
  /** links binds link slots in the network to peer network URLs. */
  links: Record<string, string>;
  actions?: string;
}

function run(cmd: string, args: string[], cwd: string): void {
  execFileSync(cmd, args, {
    cwd,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: { ...process.env, PYTHONIOENCODING: "utf-8" },
  });
}

function python(checkout: string): string {
  const bin =
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python";
  return join(checkout, ".venv", bin);
}

/**
 * patchChunking fixes the runtime build on Windows. vite.config.mjs looks for
 * node_modules with path.sep, but Vite module IDs use forward slashes, so on
 * Windows the neuro-san package lands in a circular browser chunk and the page
 * fails with "Cannot access 'ExternalAgentParsing' before initialization".
 * The edit is a no-op on Linux and macOS.
 */
function patchChunking(viteConfig: string): void {
  const broken = "id.includes(`${path.sep}node_modules${path.sep}`)";
  const fixed = "/[\\\\/]node_modules[\\\\/]/.test(id)";
  writeFileSync(
    viteConfig,
    readFileSync(viteConfig, "utf8").replace(broken, fixed),
  );
}

/** ensureNsdeploy clones, installs and builds nsDeploy under cacheDir. */
export function ensureNsdeploy(cacheDir: string): string {
  const checkout = join(cacheDir, "nsdeploy");
  if (!existsSync(checkout)) {
    run("git", ["clone", "--quiet", NSDEPLOY_REPO, checkout], cacheDir);
  }
  run("git", ["checkout", "--quiet", "--force", NSDEPLOY_COMMIT], checkout);
  patchChunking(join(checkout, "runtime-build", "vite.config.mjs"));
  if (!existsSync(python(checkout))) {
    // A restored build cache can hold .venv without the Python it links to.
    const venv = ["venv", "--quiet", "--clear", "--python", "3.11", ".venv"];
    run("uv", venv, checkout);
    run(
      "uv",
      [
        "pip",
        "install",
        "--quiet",
        "--python",
        python(checkout),
        "-r",
        "requirements.txt",
      ],
      checkout,
    );
  }
  const runtimeBuild = join(checkout, "runtime-build");
  if (!existsSync(join(runtimeBuild, "node_modules"))) {
    run(
      "npm",
      ["ci", "--no-audit", "--no-fund", "--engine-strict=false"],
      runtimeBuild,
    );
  }
  run("npm", ["run", "build"], runtimeBuild);
  return checkout;
}

/** staticBundle writes a self-contained webroot for one network. */
export function staticBundle(checkout: string, request: BundleRequest): void {
  const args = ["-m", "nsdeploy", request.hocon, "--static-bundle"];
  args.push("--out", request.out, "--site-dir", request.siteDir);
  args.push("--site-url", request.siteUrl);
  for (const [slot, url] of Object.entries(request.links)) {
    args.push("--link", `${slot}=${url}`);
  }
  if (request.actions) args.push("--actions", request.actions);
  execFileSync(python(checkout), args, {
    stdio: "inherit",
    env: { ...process.env, PYTHONIOENCODING: "utf-8", PYTHONPATH: checkout },
  });
}
