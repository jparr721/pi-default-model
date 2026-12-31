import type { Api, Model } from "@earendil-works/pi-ai";
import { describe, expect, it } from "vitest";
import { fakeModel } from "../helpers/fake-model.js";
import {
  createDefaultModelHandler,
  type DefaultModelCommandContext,
  type DefaultModelPickerRequest,
} from "../../src/default-model-command.js";
import type { DefaultModelStore } from "../../src/default-model-store.js";
import { type ModelChoice, modelKey } from "../../src/model-choices.js";

interface Notification {
  readonly message: string;
  readonly type: "info" | "warning" | "error" | undefined;
}

const models: Model<Api>[] = [
  fakeModel({ provider: "openrouter", id: "deepseek/deepseek-v4.1-flash-1017", name: "DeepSeek" }),
  fakeModel({ provider: "openai-codex", id: "gpt-5.2-codex", name: "Codex" }),
];

const currentModel = models[0] as Model<Api>;
const otherModel = models[1] as Model<Api>;

interface HarnessOptions {
  readonly stored?: { provider?: string; model?: string };
  readonly selected?: ModelChoice;
  readonly hasUI?: boolean;
  readonly mode?: "tui" | "rpc" | "json" | "print";
  readonly setModelResult?: boolean;
  readonly failWrite?: boolean;
  readonly current?: Model<Api> | undefined;
}

interface Harness {
  readonly notifications: Notification[];
  readonly writes: Array<{ provider: string; id: string }>;
  readonly picks: DefaultModelPickerRequest[];
  readonly sessionSwitches: Model<Api>[];
  run(args: string): Promise<void>;
}

function harness(options: HarnessOptions = {}): Harness {
  const notifications: Notification[] = [];
  const writes: Array<{ provider: string; id: string }> = [];
  const picks: DefaultModelPickerRequest[] = [];
  const sessionSwitches: Model<Api>[] = [];
  let stored = { provider: options.stored?.provider, model: options.stored?.model };

  const store: DefaultModelStore = {
    read: () => ({ provider: stored.provider, model: stored.model }),
    write: async (ref) => {
      if (options.failWrite) throw new Error("Could not save the default model: disk is read-only");
      writes.push({ provider: ref.provider, id: ref.id });
      stored = { provider: ref.provider, model: ref.id };
    },
  };

  const handler = createDefaultModelHandler({
    store,
    listModels: () => models,
    currentModel: () => ("current" in options ? options.current : currentModel),
    setSessionModel: async (model) => {
      sessionSwitches.push(model);
      return options.setModelResult ?? true;
    },
    findModel: (provider, id) => models.find((m) => m.provider === provider && m.id === id),
  });

  const ctx: DefaultModelCommandContext = {
    hasUI: options.hasUI ?? true,
    mode: options.mode ?? "tui",
    ui: {
      notify: (message, type) => {
        notifications.push({ message, type });
      },
      ...(options.hasUI === false
        ? {}
        : {
            pickModel: async (request) => {
              picks.push(request);
              return options.selected;
            },
          }),
    },
  };

  return {
    notifications,
    writes,
    picks,
    sessionSwitches,
    run: (args) => handler(args, ctx),
  };
}

const selection: ModelChoice = {
  provider: "openai-codex",
  id: "gpt-5.2-codex",
  name: "Codex",
  detail: "400k ctx · free",
  searchText: "openai-codex gpt-5.2-codex codex",
};

describe("/default-model", () => {
  it("writes the picked model as the default and leaves the session alone", async () => {
    const test = harness({ selected: selection });
    await test.run("");

    expect(test.writes).toEqual([{ provider: "openai-codex", id: "gpt-5.2-codex" }]);
    expect(test.sessionSwitches).toEqual([]);
    expect(test.notifications.at(-1)).toEqual({
      message:
        "Default model for new sessions: openai-codex/gpt-5.2-codex (this session is unchanged)",
      type: "info",
    });
  });

  it("opens the picker with the session model first and the default marked", async () => {
    const test = harness({
      stored: { provider: "openai-codex", model: "gpt-5.2-codex" },
      selected: undefined,
    });
    await test.run("");

    const request = test.picks[0];
    expect(request?.choices.map((choice) => modelKey(choice))).toEqual([
      modelKey(currentModel),
      modelKey(otherModel),
    ]);
    expect(request?.defaultKey).toBe("openai-codex::gpt-5.2-codex");
    expect(request?.currentKey).toBe("openrouter::deepseek/deepseek-v4.1-flash-1017");
    expect(test.writes).toEqual([]);
  });

  it("writes nothing when the picker is cancelled", async () => {
    const test = harness({ selected: undefined });
    await test.run("");
    expect(test.writes).toEqual([]);
    expect(test.notifications).toEqual([]);
  });

  it("sets a model passed as an argument without opening the picker", async () => {
    const test = harness();
    await test.run("openai-codex/gpt-5.2-codex");
    expect(test.writes).toEqual([{ provider: "openai-codex", id: "gpt-5.2-codex" }]);
    expect(test.picks).toEqual([]);
  });

  it("rejects an unknown model argument", async () => {
    const test = harness();
    await test.run("openrouter/does-not-exist");
    expect(test.writes).toEqual([]);
    expect(test.notifications).toEqual([
      {
        message: 'Unknown model "openrouter/does-not-exist". Run /default-model to pick one.',
        type: "error",
      },
    ]);
  });

  it("shows the stored default for the show argument", async () => {
    const test = harness({ stored: { provider: "aspen", model: "qwen4-35b-a3b" } });
    await test.run("show");
    expect(test.notifications).toEqual([
      { message: "Default model: aspen/qwen4-35b-a3b", type: "info" },
    ]);
    expect(test.picks).toEqual([]);
  });

  it("switches the session as well with --session", async () => {
    const test = harness({ selected: selection });
    await test.run("--session");
    expect(test.writes).toEqual([{ provider: "openai-codex", id: "gpt-5.2-codex" }]);
    expect(test.sessionSwitches).toEqual([otherModel]);
    expect(test.notifications.at(-1)).toEqual({
      message: "Session model switched to openai-codex/gpt-5.2-codex",
      type: "info",
    });
  });

  it("does not switch the session when the picked model is already active", async () => {
    const test = harness({
      selected: {
        provider: "openrouter",
        id: "deepseek/deepseek-v4.1-flash-1017",
        name: "DeepSeek",
        detail: "",
        searchText: "",
      },
    });
    await test.run("--session");
    expect(test.sessionSwitches).toEqual([]);
    expect(test.notifications.at(-1)?.message).toContain("this session already uses it");
  });

  it("reports a missing credential instead of switching", async () => {
    const test = harness({ selected: selection, setModelResult: false });
    await test.run("--session");
    expect(test.notifications.at(-1)).toEqual({
      message: "No credentials for openai-codex; this session stays on its current model.",
      type: "warning",
    });
  });

  it("explains the picker is unavailable outside the terminal UI", async () => {
    const test = harness({ hasUI: false, mode: "json" });
    await test.run("");
    expect(test.writes).toEqual([]);
    expect(test.notifications[0]?.message).toContain("needs the interactive terminal");
  });

  it("surfaces a settings write failure", async () => {
    const test = harness({ selected: selection, failWrite: true });
    await test.run("");
    expect(test.writes).toEqual([]);
    expect(test.notifications).toEqual([
      { message: "Could not save the default model: disk is read-only", type: "error" },
    ]);
  });
});
