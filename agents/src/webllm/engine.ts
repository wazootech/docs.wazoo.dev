// engine.ts loads WebLLM and the default model, once per page, only when asked.
import { CONTEXT_WINDOW, MODEL_ID } from "./config.ts";
import type { PlainMessage } from "./prompt.ts";

/** Progress is WebLLM's report while it downloads and compiles the model. */
export interface Progress {
  text: string;
  progress: number;
}

/** Completion is the part of a WebLLM chat completion this router reads. */
interface Completion {
  choices: { message: { content: string | null } }[];
}

/** ChatEngine is the part of WebLLM's MLCEngine this router uses. */
export interface ChatEngine {
  chat: {
    completions: {
      create(request: { messages: PlainMessage[]; temperature: number; max_tokens: number }): Promise<Completion>;
    };
  };
}

/** WebLlmModule is the part of @mlc-ai/web-llm this router imports. */
interface WebLlmModule {
  CreateMLCEngine(
    modelId: string,
    engineConfig: { initProgressCallback: (report: Progress) => void },
    chatOptions: { context_window_size: number },
  ): Promise<ChatEngine>;
}

let loading: Promise<ChatEngine> | undefined;
const listeners = new Set<(report: Progress) => void>();

/**
 * loadEngine imports web-llm.js (bundled beside this module) and loads the
 * model. The first call downloads the weights unless the browser cached them.
 */
export function loadEngine(moduleUrl: string): Promise<ChatEngine> {
  loading ??= (async () => {
    const url = new URL("./web-llm.js", moduleUrl).href;
    const webllm = (await import(/* @vite-ignore */ url)) as WebLlmModule;
    return webllm.CreateMLCEngine(
      MODEL_ID,
      { initProgressCallback: (report) => listeners.forEach((l) => l(report)) },
      { context_window_size: CONTEXT_WINDOW },
    );
  })();
  loading.catch(() => {
    loading = undefined;
  });
  return loading;
}

/** startedEngine returns the engine if loading has begun, without starting it. */
export function startedEngine(): Promise<ChatEngine> | undefined {
  return loading;
}

/** onProgress reports load progress to a listener. */
export function onProgress(listener: (report: Progress) => void): void {
  listeners.add(listener);
}

/** hasWebGpu reports whether this browser can run the model. */
export function hasWebGpu(): boolean {
  return typeof navigator !== "undefined" && "gpu" in navigator;
}
