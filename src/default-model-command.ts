import type { Api, Model } from "@earendil-works/pi-ai";
import type { DefaultModelStore } from "./default-model-store.js";
import {
  formatStoredDefault,
  type ModelChoice,
  modelKey,
  orderChoices,
  resolveModelSpec,
  toChoices,
} from "./model-choices.js";

export interface DefaultModelCommandDeps {
  readonly store: DefaultModelStore;
  /** Models whose provider has usable credentials, in catalogue order. */
  listModels(): readonly Model<Api>[];
  currentModel(): Model<Api> | undefined;
  /** Switch the model of the running session. Resolves false without credentials. */
  setSessionModel(model: Model<Api>): Promise<boolean>;
  /** Look up a model object for a choice so the session can switch to it. */
  findModel(provider: string, id: string): Model<Api> | undefined;
}

export interface DefaultModelPickerRequest {
  readonly choices: readonly ModelChoice[];
  readonly defaultKey: string | undefined;
  readonly currentKey: string | undefined;
}

export interface DefaultModelCommandUi {
  notify(message: string, type?: "info" | "warning" | "error"): void;
  /** Opens the searchable model list. Absent in non-interactive modes. */
  pickModel?(request: DefaultModelPickerRequest): Promise<ModelChoice | undefined>;
}

export interface DefaultModelCommandContext {
  readonly hasUI: boolean;
  readonly mode: "tui" | "rpc" | "json" | "print";
  readonly ui: DefaultModelCommandUi;
}

const SESSION_FLAG = "--session";

function splitArgs(args: string): { readonly spec: string; readonly alsoSession: boolean } {
  const words = args.split(/\s+/).filter(Boolean);
  const alsoSession = words.includes(SESSION_FLAG);
  const spec = words.filter((word) => word !== SESSION_FLAG).join(" ");
  return { spec, alsoSession };
}

function storedKeys(store: DefaultModelStore): {
  defaultKey: string | undefined;
  storedLabel: string;
} {
  const stored = store.read();
  const defaultKey =
    stored.provider && stored.model
      ? modelKey({ provider: stored.provider, id: stored.model })
      : undefined;
  return { defaultKey, storedLabel: formatStoredDefault(stored) };
}

export function createDefaultModelHandler(deps: DefaultModelCommandDeps) {
  return async (args: string, ctx: DefaultModelCommandContext): Promise<void> => {
    const { spec, alsoSession } = splitArgs(args);
    const { defaultKey, storedLabel } = storedKeys(deps.store);

    if (spec === "show" || spec === "status") {
      ctx.ui.notify(`Default model: ${storedLabel}`, "info");
      return;
    }

    const currentModel = deps.currentModel();
    const currentKey = currentModel ? modelKey(currentModel) : undefined;

    if (spec) {
      const choices = toChoices(deps.listModels());
      const resolved = resolveModelSpec(choices, spec);
      if (!resolved.ok) {
        ctx.ui.notify(resolved.reason, "error");
        return;
      }
      await applyChoice(resolved.choice, { alsoSession, currentKey, deps, ctx });
      return;
    }

    if (!ctx.hasUI || !ctx.ui.pickModel) {
      ctx.ui.notify(
        `Default model: ${storedLabel}. The picker needs the interactive terminal; pass a model name to set it directly.`,
        "info",
      );
      return;
    }

    const choice = await ctx.ui.pickModel({
      choices: orderChoices(toChoices(deps.listModels()), { currentKey, defaultKey }),
      defaultKey,
      currentKey,
    });
    if (!choice) return;

    await applyChoice(choice, { alsoSession, currentKey, deps, ctx });
  };
}

interface ApplyArgs {
  readonly alsoSession: boolean;
  readonly currentKey: string | undefined;
  readonly deps: DefaultModelCommandDeps;
  readonly ctx: DefaultModelCommandContext;
}

async function applyChoice(choice: ModelChoice, args: ApplyArgs): Promise<void> {
  const { alsoSession, currentKey, deps, ctx } = args;
  const key = modelKey(choice);
  const label = `${choice.provider}/${choice.id}`;

  try {
    await deps.store.write({ provider: choice.provider, id: choice.id });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    ctx.ui.notify(message, "error");
    return;
  }

  const sessionNote =
    key === currentKey ? "this session already uses it" : "this session is unchanged";
  ctx.ui.notify(`Default model for new sessions: ${label} (${sessionNote})`, "info");

  if (!alsoSession || key === currentKey) return;

  const model = deps.findModel(choice.provider, choice.id);
  if (!model) {
    ctx.ui.notify(`Cannot switch this session: ${label} is no longer available.`, "warning");
    return;
  }
  const switched = await deps.setSessionModel(model);
  if (!switched) {
    ctx.ui.notify(
      `No credentials for ${choice.provider}; this session stays on its current model.`,
      "warning",
    );
    return;
  }
  ctx.ui.notify(`Session model switched to ${label}`, "info");
}
