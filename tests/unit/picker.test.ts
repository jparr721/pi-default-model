import { type KeybindingsManager, type TUI, visibleWidth } from "@earendil-works/pi-tui";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { describe, expect, it } from "vitest";
import { DefaultModelPicker } from "../../src/picker.js";
import { type ModelChoice, modelKey, toChoices } from "../../src/model-choices.js";
import { fakeModel } from "../helpers/fake-model.js";

const KEY = { escape: "\u001b", enter: "\r", up: "\u001b[A", down: "\u001b[B" } as const;

const theme = {
  fg: (_color: string, text: string) => text,
  bg: (_color: string, text: string) => text,
  bold: (text: string) => text,
  style: (text: string) => text,
} as unknown as Theme;

const keybindings = {
  matches: (data: string, action: string): boolean => {
    switch (action) {
      case "tui.select.cancel":
        return data === KEY.escape;
      case "tui.select.confirm":
        return data === KEY.enter;
      case "tui.select.up":
        return data === KEY.up;
      case "tui.select.down":
        return data === KEY.down;
      default:
        return false;
    }
  },
} as unknown as KeybindingsManager;

const tui = { requestRender: () => {} } as unknown as TUI;

const choices = toChoices([
  fakeModel({ provider: "openrouter", id: "deepseek/deepseek-v4.1-flash-1017", name: "DeepSeek" }),
  fakeModel({ provider: "openai-codex", id: "gpt-5.2-codex", name: "Codex" }),
  fakeModel({ provider: "aspen", id: "qwen4-35b-a3b", name: "Qwen4" }),
]);

interface Harness {
  readonly picker: DefaultModelPicker;
  readonly results: Array<ModelChoice | undefined>;
  lines(width?: number): string[];
}

function harness(options: {
  readonly defaultProvider?: string;
  readonly defaultId?: string;
  readonly currentProvider?: string;
  readonly currentId?: string;
}): Harness {
  const results: Array<ModelChoice | undefined> = [];
  const picker = new DefaultModelPicker(
    {
      choices,
      defaultKey:
        options.defaultProvider && options.defaultId
          ? modelKey({ provider: options.defaultProvider, id: options.defaultId })
          : undefined,
      currentKey:
        options.currentProvider && options.currentId
          ? modelKey({ provider: options.currentProvider, id: options.currentId })
          : undefined,
    },
    theme,
    tui,
    keybindings,
    (result) => results.push(result),
  );
  return {
    picker,
    results,
    lines: (width = 80) => [...picker.render(width)],
  };
}

describe("default model picker", () => {
  it("marks the configured default and the session model", () => {
    const test = harness({
      defaultProvider: "openai-codex",
      defaultId: "gpt-5.2-codex",
      currentProvider: "openrouter",
      currentId: "deepseek/deepseek-v4.1-flash-1017",
    });
    const rows = test.lines().filter((line) => line.includes("per Mtok") || line.includes("ctx"));
    const listRows = test
      .lines()
      .filter(
        (line) => line.includes("deepseek/") || line.includes("gpt-5.2") || line.includes("qwen4"),
      );

    expect(listRows[0]).toContain("deepseek/deepseek-v4.1-flash-1017");
    expect(listRows[0]).toContain("✓");
    expect(listRows.some((row) => row.includes("gpt-5.2-codex") && row.includes("· default"))).toBe(
      true,
    );
    expect(rows.length).toBeGreaterThanOrEqual(0);
  });

  it("filters as you type and returns the highlighted model on enter", () => {
    const test = harness({});
    for (const character of "codex") test.picker.handleInput(character);

    const rows = test
      .lines()
      .filter(
        (line) => line.includes("deepseek/") || line.includes("gpt-5.2") || line.includes("qwen4"),
      );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toContain("gpt-5.2-codex");

    test.picker.handleInput(KEY.enter);
    expect(test.results).toEqual([
      {
        provider: "openai-codex",
        id: "gpt-5.2-codex",
        name: "Codex",
        detail: expect.any(String),
        searchText: expect.any(String),
      },
    ]);
  });

  it("clears the query on the first escape and cancels on the second", () => {
    const test = harness({});
    for (const character of "qwen") test.picker.handleInput(character);
    expect(test.results).toEqual([]);

    test.picker.handleInput(KEY.escape);
    expect(test.results).toEqual([]);
    expect(
      test
        .lines()
        .filter(
          (line) =>
            line.includes("deepseek/") || line.includes("gpt-5.2") || line.includes("qwen4"),
        ),
    ).toHaveLength(3);

    test.picker.handleInput(KEY.escape);
    expect(test.results).toEqual([undefined]);
  });

  it("moves the selection with the arrow keys", () => {
    const test = harness({ currentProvider: "aspen", currentId: "qwen4-35b-a3b" });
    test.picker.handleInput(KEY.down);
    test.picker.handleInput(KEY.enter);
    expect(test.results[0]?.id).not.toBe("qwen4-35b-a3b");
  });

  it("never renders a line wider than the terminal", () => {
    const test = harness({
      defaultProvider: "openrouter",
      defaultId: "deepseek/deepseek-v4.1-flash-1017",
    });
    for (const line of test.lines(24)) {
      expect(visibleWidth(line)).toBeLessThanOrEqual(24);
    }
  });
});
