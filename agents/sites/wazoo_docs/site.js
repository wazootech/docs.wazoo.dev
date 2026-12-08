// @ts-check
// site.js runs after the nsDeploy UI boots. It adds this site's private
// context (sly_data) to every turn. wazoo_docs.hocon allows only docs_locale
// to reach a linked network; visitor_session never leaves this site.

/** @returns {string} a random ID for this tab's visit. */
function visitorSession() {
  const key = "wazoo-docs-visitor-session";
  let id = sessionStorage.getItem(key);
  if (!id) {
    id = crypto.randomUUID();
    sessionStorage.setItem(key, id);
  }
  return id;
}

/**
 * @param {{ runtime: { engine: { streamTurn: (text: string, options?: { slyData?: Record<string, unknown> }) => unknown } } }} site
 */
export function customize({ runtime }) {
  const engine = runtime.engine;
  const streamTurn = engine.streamTurn.bind(engine);
  engine.streamTurn = (text, options = {}) =>
    streamTurn(text, {
      ...options,
      slyData: {
        ...options.slyData,
        docs_locale: navigator.language || "en",
        visitor_session: visitorSession(),
      },
    });
}
