# Wazoo agent site (agentic.wazoo.dev)

This folder publishes Wazoo's entry for the Open Agentic Web Challenge: an agent
site that follows the
[Minimum Viable Specification for a Worldwide Agentic Web](https://github.com/cognizant-ai-labs/agentic-web),
MVP Profile 0.3. Your browser runs the agents. The site's published default
router is an in-browser model (Qwen2.5 1.5B Instruct on
[WebLLM](https://github.com/mlc-ai/web-llm) and WebGPU), downloaded only after
you select the button that shows its size. You can use your own model key (BYOK)
instead. There is no server-side agent runtime.

Owner: @EthanThatOneKid. It is not Mintlify content: `.mintignore` excludes it,
because Mintlify adds every JavaScript file in the repository to every docs
page.

## What it publishes

| Path                            | What it is                                                                    |
| ------------------------------- | ----------------------------------------------------------------------------- |
| `networks/wazoo_docs.hocon`     | The `wazoo_docs` network: a docs guide and a `memory_keeper` agent            |
| `networks/wazoo_glossary.hocon` | The `wazoo_glossary` peer network, published on a second origin               |
| `src/actions.ts`                | Browser actions: `remember_fact`, `query_memory`, `check_fact`, `act_on_fact` |
| `src/webllm/`                   | The default router: an OpenAI-compatible endpoint inside the page on WebLLM   |
| `sites/<network>/`              | Page layout, theme and `site.js` for each network                             |
| `scripts/build.ts`              | Builds both webroots into `dist/` with the nsDeploy reference runtime         |
| `test/e2e.ts`                   | Checks the specification's Section 6 list in a browser                        |

The memory is a world in your browser's IndexedDB, built from
`@wazootech/worlds-indexeddb`, `@wazootech/sparql-engine` and the `shacl` module
of `@wazootech/worlds-sdk`. Each fact carries its source and a trust level.
`worlds-indexeddb` is
[parked](https://github.com/wazootech/worlds-sdk-ts/blob/main/ARCHITECTURE.md#parked-backends)
at 0.16.3 and needs that exact SDK version, so keep both there. Every write is
checked against SHACL shapes, and `act_on_fact` is refused when the fact's
source is not verified. The runtime shows you each action and its arguments
before it runs one.

Facts use the terms of [schema.wazoo.dev](https://schema.wazoo.dev/). A visitor
who came before that has facts in older terms, in the `wazoo-docs-memory`
database. When a page first opens the memory, it copies them, in the new terms,
to `wazoo-docs-memory-2`. It leaves the older database alone, so a rolled back
site still works.

## Build and run locally

You need Node.js 24 or newer, Git, and [uv](https://docs.astral.sh/uv/) with
Python 3.11. The build clones
[nsDeploy](https://github.com/cognizant-ai-lab/nsdeploy) (Apache-2.0) at a
pinned commit into `.cache/`.

```sh
npm ci
npm run build
npm run dev:docs   # http://127.0.0.1:8791/
npm run dev:peer   # http://localhost:8792/
```

Open the docs site and select the download button to use the default model, or
open AI model settings and enter a router, model and key. The key stays in your
browser and goes only to that router.

## Test

With both sites running:

```sh
PLAYWRIGHT_CHANNEL=chrome npm run test:e2e
```

Set `DOCS_URL` and `PEER_URL` to test deployed sites. A scripted stub answers
every model call through Playwright routes, and a fake `web-llm.js` stands in
for WebLLM, so no real model, weights or key are used. It checks the published
default router and that nothing downloads before the click, that a new visitor
sees the free in-browser model before BYOK, a retry after a failed download, a
page load with no error responses, BYOK routing, the four browser actions with
confirmation and SHACL refusal, the same refusal for a returning visitor's old
facts, consent before the peer is contacted, that the peer never receives the
key and can't change the router, that only the allowed `docs_locale`
private-context field reaches the peer, and visible errors for a composition
cycle, an over-budget request, a denied origin, a network name the peer doesn't
publish and an invalid peer network.

## Deploy

Live at https://agentic.wazoo.dev (Worker `wazoo-docs-agents`) and
https://glossary.wazoo.dev (Worker `wazoo-agents-glossary`), each a Worker
custom domain in the `wazoo.dev` zone. `docs.wazoo.dev/agents` redirects to the
docs agent site.

Each Worker deploys through Cloudflare Workers Builds when a change under
`agents/` merges to `main`. Both builds use root directory `agents` and set
`SKIP_DEPENDENCY_INSTALL=1`, because Builds otherwise installs with the
repository root's pnpm. Each runs `npm ci`, then `npm run build` with
`DOCS_SITE_URL=https://agentic.wazoo.dev` and
`PEER_SITE_URL=https://glossary.wazoo.dev`, then
`npx wrangler deploy -c wrangler.docs.jsonc` or
`npx wrangler deploy -c wrangler.peer.jsonc`. Previews are off.

To deploy by hand instead, or to check the deployed sites:

```sh
npm ci
DOCS_SITE_URL=https://agentic.wazoo.dev PEER_SITE_URL=https://glossary.wazoo.dev npm run build
npx wrangler deploy -c wrangler.peer.jsonc
npx wrangler deploy -c wrangler.docs.jsonc
DOCS_URL=https://agentic.wazoo.dev PEER_URL=https://glossary.wazoo.dev PLAYWRIGHT_CHANNEL=chrome npm run test:e2e
```

To take a site down, `npx wrangler delete -c wrangler.docs.jsonc` (or
`wrangler.peer.jsonc`) removes the Worker and its custom domain. To roll back
one version, `npx wrangler rollback`.

`dist/<site>/_headers` sets `Access-Control-Allow-Origin: *` on the public
artifacts and a Content-Security-Policy on the page. The page also gets
`Cache-Control: no-transform`, so Cloudflare doesn't inject its Web Analytics
beacon, a third-party script the CSP would block.
