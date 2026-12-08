// config.ts names the in-browser model the site publishes as its default.

/** MODEL_ID is the WebLLM model behind the site's default router. */
export const MODEL_ID = "Qwen2.5-1.5B-Instruct-q4f16_1-MLC";
/** MODEL_LABEL is the model's name as the page shows it. */
export const MODEL_LABEL = "Qwen2.5 1.5B Instruct";
/** DOWNLOAD_LABEL is the one-time download, shown before the visitor agrees. */
export const DOWNLOAD_LABEL = "about 900 MB";
/** CONTEXT_WINDOW is the model's context size, in tokens. */
export const CONTEXT_WINDOW = 8192;

/**
 * LOCAL_CREDENTIAL fills nsDeploy's API key slot for the in-page router,
 * because the runtime asks for a key before any non-mock router. It is not a
 * secret: requests to the in-page router never leave the browser.
 */
export const LOCAL_CREDENTIAL = "in-browser-model";

/** CONSENT_ITEM records, for this tab, that the visitor agreed to the download. */
export const CONSENT_ITEM = "wazoo-webllm-consent";

/** TabSetup names nsDeploy's per-tab inference settings in sessionStorage. */
export const TAB_SETUP = {
  key: "nsweb-byok-tab-key",
  router: "nsweb-byok-router",
  model: "nsweb-byok-model",
} as const;

/** routerBase is the in-page router's base URL, beside this module. */
export function routerBase(moduleUrl: string): string {
  return new URL("./v1", moduleUrl).href;
}
