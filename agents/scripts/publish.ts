// publish.ts adjusts a generated webroot for Cloudflare Workers static assets:
// it narrows the peer policy to an allowlist, adds a favicon and writes the
// _headers file.
// The page CSP allows 'wasm-unsafe-eval' for the in-browser model's WebGPU
// kernels; it still allows no script from another origin.
import { createHash } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Manifest is the part of agent-manifest.json this step rewrites. */
interface Manifest {
  allowed_peers?: string[];
  peer_policy?: Record<string, unknown>;
}

/**
 * allowlistPeers replaces nsDeploy's default open peer policy: the site may
 * contact only the origins in allowed_peers (itself and its linked peers),
 * so any other origin is refused before a request is made.
 */
function allowlistPeers(webroot: string): void {
  const path = join(webroot, "agent-manifest.json");
  const manifest = JSON.parse(readFileSync(path, "utf8")) as Manifest;
  manifest.peer_policy = {
    mode: "allowlist",
    note: "Only the origins in allowed_peers may be contacted, each after the visitor consents.",
  };
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
}

/** FAVICON is the site icon, so browsers don't request a missing favicon.ico. */
const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#0ea5e9"/><path d="M6 9l4 14 6-10 6 10 4-14" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg>
`;

/** addFavicon writes favicon.svg and links it from index.html. */
function addFavicon(webroot: string): void {
  writeFileSync(join(webroot, "favicon.svg"), FAVICON);
  const indexPath = join(webroot, "index.html");
  const link = '<link rel="icon" href="./favicon.svg" type="image/svg+xml" />';
  writeFileSync(indexPath, readFileSync(indexPath, "utf8").replace("</head>", `  ${link}
</head>`));
}

/** inlineScriptHashes lists CSP hashes of index.html's inline scripts. */
function inlineScriptHashes(webroot: string): string[] {
  // Browsers hash the script text after HTML newline normalization.
  const html = readFileSync(join(webroot, "index.html"), "utf8").replace(
    /\r\n?/g,
    "\n",
  );
  const scripts = html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g);
  return [...scripts]
    .filter((match) => match[1].trim().length > 0)
    .map((match) => {
      const digest = createHash("sha256").update(match[1]).digest("base64");
      return `'sha256-${digest}'`;
    });
}

/**
 * contentSecurityPolicy keeps third-party scripts off the page that holds the
 * visitor's key. connect-src stays open to https: because the visitor picks
 * their own model router; loopback is allowed for local models.
 */
function contentSecurityPolicy(webroot: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval' ${inlineScriptHashes(webroot).join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "connect-src 'self' https: http://127.0.0.1:* http://localhost:*",
    "worker-src 'self' blob:",
    "frame-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

/**
 * finalize moves nsDeploy's _headers (which carries the CORS rules for the
 * public artifacts) to the assets root and adds page-wide security headers.
 */
export function finalize(assetsRoot: string, prefix: string): void {
  const webroot = join(assetsRoot, prefix);
  allowlistPeers(webroot);
  addFavicon(webroot);
  const generated = join(webroot, "_headers");
  const headers = join(assetsRoot, "_headers");
  if (generated !== headers) renameSync(generated, headers);
  const page = [
    prefix ? `/${prefix}/*` : "/*",
    `  Content-Security-Policy: ${contentSecurityPolicy(webroot)}`,
    // no-transform stops Cloudflare from injecting its Web Analytics beacon,
    // a third-party script the CSP would block anyway. The rest is the
    // Workers assets default: revalidate on every load.
    "  Cache-Control: public, max-age=0, must-revalidate, no-transform",
    "  X-Content-Type-Options: nosniff",
    "  Referrer-Policy: strict-origin-when-cross-origin",
    "",
  ].join("\n");
  writeFileSync(headers, `${readFileSync(headers, "utf8").trimEnd()}\n${page}`);
}
