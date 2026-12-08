// panel.ts offers the site's default in-browser model above the chat. Nothing
// downloads until the visitor selects the button that names the size.
import { DOWNLOAD_LABEL, MODEL_LABEL } from "./config.ts";
import { hasWebGpu, loadEngine, onProgress, startedEngine } from "./engine.ts";
import { presentDefaultFirst } from "./intro.ts";
import { stopDefaultModel, useDefaultModel, usingDefaultModel } from "./session.ts";

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

/**
 * loadFailure explains a failed load. WebLLM caches each file it finishes, so
 * a retry downloads only what is missing.
 */
export function loadFailure(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const network = /failed to fetch|network|load failed/i.test(text);
  const reason = network ? "the download was interrupted (network error)" : `it stopped with "${text}"`;
  return `The model didn't finish loading: ${reason}. Select Retry download to continue; files already downloaded stay cached. You can also use your own key in AI model settings.`;
}

/** retryOnFailure shows loadFailure and turns button into a retry button. */
function retryOnFailure(error: unknown, status: HTMLElement, button: HTMLButtonElement): void {
  status.textContent = loadFailure(error);
  button.textContent = "Retry download";
  button.dataset.wazooModel = "retry";
  button.disabled = false;
  button.hidden = false;
}

function activePanel(panel: HTMLElement, status: HTMLElement): void {
  panel.append(element("p", `Default model: ${MODEL_LABEL}, running in this browser. Nothing you type leaves the page for inference.`));
  const retry = element("button");
  retry.type = "button";
  retry.hidden = true;
  retry.addEventListener("click", () => {
    retry.disabled = true;
    loadEngine(import.meta.url).then(() => (retry.hidden = true), (error: unknown) => retryOnFailure(error, status, retry));
  });
  startedEngine()?.catch((error: unknown) => retryOnFailure(error, status, retry));
  const stop = element("button", "Use my own key instead");
  stop.type = "button";
  stop.addEventListener("click", () => {
    stopDefaultModel();
    location.reload();
  });
  panel.append(status, retry, stop);
}

function offerPanel(panel: HTMLElement, status: HTMLElement): void {
  panel.append(element("p", `Run the agents on the site's default model, ${MODEL_LABEL}, in your browser with WebGPU. No key or account. The first use downloads ${DOWNLOAD_LABEL} of model weights, which your browser caches.`));
  const start = element("button", `Download ${DOWNLOAD_LABEL} and use`);
  start.type = "button";
  start.dataset.wazooModel = "download";
  start.addEventListener("click", async () => {
    start.disabled = true;
    try {
      await loadEngine(import.meta.url);
      useDefaultModel();
      location.reload();
    } catch (error) {
      retryOnFailure(error, status, start);
    }
  });
  panel.append(start, status);
}

/** mountPanel adds the default-model panel to the top of the agent UI. */
export function mountPanel(root: HTMLElement): void {
  const panel = element("section");
  panel.className = "wazoo-default-model";
  panel.style.cssText = "padding:8px 12px;font-size:13px;border-bottom:1px solid #8884";
  const status = element("p");
  status.setAttribute("role", "status");
  onProgress((report) => {
    status.textContent = report.text;
  });
  if (usingDefaultModel()) activePanel(panel, status);
  else if (hasWebGpu()) {
    offerPanel(panel, status);
    presentDefaultFirst(root);
  } else panel.append(element("p", `This browser has no WebGPU, so the site's default model (${MODEL_LABEL}) can't run here. Use AI model settings with your own key.`));
  (root.querySelector(".ns-chat") ?? root).prepend(panel);
}
