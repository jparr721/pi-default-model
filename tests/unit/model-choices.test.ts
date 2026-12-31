import { describe, expect, it } from "vitest";
import { fakeModel } from "../helpers/fake-model.js";
import {
  filterChoices,
  formatContextWindow,
  formatStoredDefault,
  modelKey,
  orderChoices,
  parseModelKey,
  resolveModelSpec,
  toChoices,
} from "../../src/model-choices.js";

const models = [
  fakeModel({
    provider: "openrouter",
    id: "deepseek/deepseek-v4.1-flash-1017",
    name: "DeepSeek V4.1",
    input: 0.27,
    output: 1.1,
    contextWindow: 163_840,
    reasoning: true,
  }),
  fakeModel({
    provider: "openai-codex",
    id: "gpt-5.2-codex",
    name: "GPT-5.2 Codex",
    contextWindow: 400_000,
  }),
  fakeModel({
    provider: "aspen",
    id: "qwen4-35b-a3b",
    name: "Qwen4 35B A3B",
    contextWindow: 131_072,
  }),
];

describe("model keys", () => {
  it("round-trips a provider and model id that contains slashes", () => {
    const key = modelKey({ provider: "openrouter", id: "deepseek/deepseek-v4.1-flash-1017" });
    expect(key).toBe("openrouter::deepseek/deepseek-v4.1-flash-1017");
    expect(parseModelKey(key)).toEqual({
      provider: "openrouter",
      id: "deepseek/deepseek-v4.1-flash-1017",
    });
  });

  it("rejects a key without a separator or without an id", () => {
    expect(parseModelKey("openrouter")).toBeUndefined();
    expect(parseModelKey("::gpt-5")).toBeUndefined();
    expect(parseModelKey("openrouter::")).toBeUndefined();
  });
});

describe("formatting", () => {
  it("formats context windows in thousands and millions", () => {
    expect(formatContextWindow(131_072)).toBe("131k ctx");
    expect(formatContextWindow(1_000_000)).toBe("1M ctx");
    expect(formatContextWindow(1_048_576)).toBe("1.0M ctx");
    expect(formatContextWindow(0)).toBe("unknown context");
  });

  it("formats prices per million tokens and marks free models", () => {
    const [paid, free] = toChoices([models[0] as never, models[2] as never]);
    expect(paid?.detail).toBe("164k ctx · $0.27/$1.1 per Mtok · reasoning");
    expect(free?.detail).toBe("131k ctx · free");
  });

  it("describes an unset default", () => {
    expect(formatStoredDefault({ provider: undefined, model: undefined })).toContain(
      "no default model configured",
    );
    expect(formatStoredDefault({ provider: "openrouter", model: "deepseek/x" })).toBe(
      "openrouter/deepseek/x",
    );
  });
});

describe("ordering", () => {
  it("puts the session model first, then the default, then sorts by provider and id", () => {
    const choices = toChoices(models);
    const ordered = orderChoices(choices, {
      currentKey: modelKey({ provider: "openai-codex", id: "gpt-5.2-codex" }),
      defaultKey: modelKey({ provider: "openrouter", id: "deepseek/deepseek-v4.1-flash-1017" }),
    });
    expect(ordered.map((choice) => choice.provider)).toEqual([
      "openai-codex",
      "openrouter",
      "aspen",
    ]);
  });

  it("keeps catalogue order stable when neither key matches", () => {
    const ordered = orderChoices(toChoices(models), {});
    expect(ordered.map((choice) => choice.provider)).toEqual([
      "aspen",
      "openai-codex",
      "openrouter",
    ]);
  });
});

describe("filtering", () => {
  it("matches provider, id and name tokens", () => {
    const choices = toChoices(models);
    expect(filterChoices(choices, "codex").map((choice) => choice.id)).toEqual(["gpt-5.2-codex"]);
    expect(filterChoices(choices, "aspen").map((choice) => choice.id)).toEqual(["qwen4-35b-a3b"]);
    expect(filterChoices(choices, "deepseek").map((choice) => choice.id)).toEqual([
      "deepseek/deepseek-v4.1-flash-1017",
    ]);
  });

  it("returns every model for an empty query", () => {
    expect(filterChoices(toChoices(models), "   ")).toHaveLength(models.length);
  });
});

describe("resolving a typed model", () => {
  const choices = toChoices(models);

  it("accepts provider/id", () => {
    const result = resolveModelSpec(choices, "openrouter/deepseek/deepseek-v4.1-flash-1017");
    expect(result.ok && result.choice.id).toBe("deepseek/deepseek-v4.1-flash-1017");
  });

  it("accepts a unique bare id, case-insensitively", () => {
    const result = resolveModelSpec(choices, "GPT-5.2-CODEX");
    expect(result.ok && result.choice.provider).toBe("openai-codex");
  });

  it("reports an unknown model", () => {
    const result = resolveModelSpec(choices, "gpt-9");
    expect(result).toEqual({
      ok: false,
      reason: 'Unknown model "gpt-9". Run /default-model to pick one.',
    });
  });

  it("reports an id that exists on several providers", () => {
    const shared = [
      { provider: "alpha", id: "shared", name: "Shared", detail: "", searchText: "alpha shared" },
      { provider: "beta", id: "shared", name: "Shared", detail: "", searchText: "beta shared" },
    ];
    expect(resolveModelSpec(shared, "shared")).toEqual({
      ok: false,
      reason: '"shared" exists on several providers (alpha, beta).',
    });
  });
});
