// session.ts switches this tab between the in-page default router and the
// visitor's own key, through nsDeploy's per-tab setup in sessionStorage.
import { CONSENT_ITEM, LOCAL_CREDENTIAL, MODEL_ID, routerBase, TAB_SETUP } from "./config.ts";

/** ROUTER_BASE is the in-page router's base URL. */
export const ROUTER_BASE = routerBase(import.meta.url);

/** useDefaultModel points this tab's nsDeploy setup at the in-page router. */
export function useDefaultModel(): void {
  sessionStorage.setItem(CONSENT_ITEM, MODEL_ID);
  sessionStorage.setItem(TAB_SETUP.key, LOCAL_CREDENTIAL);
  sessionStorage.setItem(TAB_SETUP.router, ROUTER_BASE);
  sessionStorage.setItem(TAB_SETUP.model, MODEL_ID);
}

/** usingDefaultModel reports whether this tab runs on the in-page router. */
export function usingDefaultModel(): boolean {
  return sessionStorage.getItem(TAB_SETUP.router) === ROUTER_BASE;
}

/** stopDefaultModel clears this tab's in-browser setup. */
export function stopDefaultModel(): void {
  for (const item of [CONSENT_ITEM, TAB_SETUP.key, TAB_SETUP.router, TAB_SETUP.model]) {
    sessionStorage.removeItem(item);
  }
}

