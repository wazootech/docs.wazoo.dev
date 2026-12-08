// intro.ts makes the free in-browser model the first thing a new visitor sees.
// nsDeploy asks for an API key whenever no key is set, so before the model is
// downloaded its header badge says "API key required" and its welcome message
// is about keys. This rewrites both to offer the in-browser model first and
// BYOK second, and closes the settings panel nsDeploy opens for the key.
import { DOWNLOAD_LABEL, MODEL_LABEL } from "./config.ts";

/** BADGE_TEXT is the header badge before the model is downloaded. */
export const BADGE_TEXT = `Free in-browser model (download ${DOWNLOAD_LABEL})`;

/** welcomeText is the first chat message, after the network's title. */
export function welcomeText(title: string): string {
  return [
    title,
    `To start, use the free in-browser model, ${MODEL_LABEL}: select "Download ${DOWNLOAD_LABEL} and use" above. No key or account, and nothing you type leaves the page.`,
    "Or use your own key: open ⚙ AI model settings, choose a provider and paste the key.",
  ].join("\n\n");
}

/** presentDefaultFirst rewrites the badge, welcome and settings for a new visitor. */
export function presentDefaultFirst(root: HTMLElement): void {
  const badge = root.querySelector<HTMLElement>(".ns-llmbadge.error");
  if (badge) {
    badge.className = "ns-llmbadge pending";
    badge.textContent = BADGE_TEXT;
    badge.title = "Runs in this browser with WebGPU after you select the download button. Or use your own key in AI model settings.";
  }
  const welcome = root.querySelector<HTMLElement>(".ns-msgs .ns-msg.bot");
  if (welcome && welcome.dataset.welcome !== "true") {
    // nsDeploy writes "<title>\n\n<setup message>"; keep the title.
    const text = welcome.textContent ?? "";
    const title = text.includes("\n\n") ? text.slice(0, text.lastIndexOf("\n\n")) : text;
    welcome.textContent = welcomeText(title);
  }
  root.querySelector("details.ns-settings")?.removeAttribute("open");
}
