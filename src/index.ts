import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
  createDefaultModelHandler,
  type DefaultModelPickerRequest,
} from "./default-model-command.js";
import { createDefaultModelStore } from "./default-model-store.js";
import type { ModelChoice } from "./model-choices.js";
import { DefaultModelPicker } from "./picker.js";

const ARGUMENT_COMPLETIONS = [
  {
    value: "show",
    label: "show",
    description: "Print the configured default model without opening the picker",
  },
  {
    value: "--session",
    label: "--session",
    description: "Also switch the model of this session",
  },
] as const;

async function pickModel(
  ctx: ExtensionContext,
  request: DefaultModelPickerRequest,
): Promise<ModelChoice | undefined> {
  if (ctx.mode !== "tui") return undefined;
  return ctx.ui.custom<ModelChoice | undefined>(
    (tui, theme, keybindings, done) =>
      new DefaultModelPicker(request, theme, tui, keybindings, done),
    { blocked: { kind: "question", message: "Choose the default model" } },
  );
}

export default function defaultModelExtension(pi: ExtensionAPI) {
  pi.registerCommand("default-model", {
    description: "Search and set the default model used by new sessions",
    getArgumentCompletions: (prefix) => {
      const normalized = prefix.trim().toLowerCase();
      const matches = ARGUMENT_COMPLETIONS.filter((item) =>
        item.value.toLowerCase().startsWith(normalized),
      );
      return matches.length > 0 ? [...matches] : [...ARGUMENT_COMPLETIONS];
    },
    handler: async (args, ctx) => {
      const handle = createDefaultModelHandler({
        store: createDefaultModelStore({ cwd: ctx.cwd }),
        listModels: () => ctx.modelRegistry.getAvailable(),
        currentModel: () => ctx.model,
        setSessionModel: (model) => pi.setModel(model),
        findModel: (provider, id) => ctx.modelRegistry.find(provider, id),
      });

      await handle(args, {
        hasUI: ctx.hasUI,
        mode: ctx.mode,
        ui: {
          notify: (message, type) => ctx.ui.notify(message, type),
          pickModel: (request) => pickModel(ctx, request),
        },
      });
    },
  });
}
