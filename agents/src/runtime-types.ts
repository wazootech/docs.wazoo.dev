// runtime-types.ts names the parts of nsDeploy's action registration API that
// this site uses. See docs/actions.md in cognizant-ai-lab/nsdeploy.

/** JsonSchema is an action's input schema, in nsDeploy's supported subset. */
export type JsonSchema = Record<string, unknown>;

/** ActionEffect is the site's own declaration of what an action changes. */
export type ActionEffect = "read" | "write" | "irreversible";

/** ActionContext is what the runtime passes to a handler. */
export interface ActionContext {
  /** requestId is stable for one submission; handlers use it for idempotency. */
  requestId: string;
  signal?: AbortSignal;
}

/** ActionDefinition registers one browser action with the runtime. */
export interface ActionDefinition<Args> {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  effect: ActionEffect;
  availability: "local-only";
  execute(args: Args, context: ActionContext): Promise<unknown>;
}

/** ActionRegistry is the object nsDeploy passes to registerActions. */
export interface ActionRegistry {
  register<Args>(definition: ActionDefinition<Args>): string;
}
