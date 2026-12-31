import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDefaultModelStore } from "../../src/default-model-store.js";

let agentDir: string;

beforeEach(async () => {
  agentDir = await mkdtemp(join(tmpdir(), "pi-default-model-"));
});

afterEach(async () => {
  await rm(agentDir, { recursive: true, force: true });
});

async function readSettings(): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(join(agentDir, "settings.json"), "utf8")) as Record<
    string,
    unknown
  >;
}

describe("default model store", () => {
  it("reports an unset default when settings do not set one", async () => {
    await writeFile(join(agentDir, "settings.json"), `${JSON.stringify({ theme: "gruvbox" })}\n`);
    const store = createDefaultModelStore({ cwd: agentDir, agentDir });
    expect(store.read()).toEqual({ provider: undefined, model: undefined });
  });

  it("writes the default model and keeps unrelated settings", async () => {
    await writeFile(
      join(agentDir, "settings.json"),
      `${JSON.stringify({ theme: "gruvbox", packages: ["npm:pi-subagents"] }, null, 2)}\n`,
    );
    const store = createDefaultModelStore({ cwd: agentDir, agentDir });

    await store.write({ provider: "openrouter", id: "deepseek/deepseek-v4.1-flash-1017" });

    expect(store.read()).toEqual({
      provider: "openrouter",
      model: "deepseek/deepseek-v4.1-flash-1017",
    });
    const persisted = await readSettings();
    expect(persisted.defaultProvider).toBe("openrouter");
    expect(persisted.defaultModel).toBe("deepseek/deepseek-v4.1-flash-1017");
    expect(persisted.theme).toBe("gruvbox");
    expect(persisted.packages).toEqual(["npm:pi-subagents"]);
  });

  it("creates settings.json when the file does not exist yet", async () => {
    const store = createDefaultModelStore({ cwd: agentDir, agentDir });
    await store.write({ provider: "aspen", id: "qwen4-35b-a3b" });
    const persisted = await readSettings();
    expect(persisted.defaultProvider).toBe("aspen");
    expect(persisted.defaultModel).toBe("qwen4-35b-a3b");
  });

  it("replaces a previous default", async () => {
    const store = createDefaultModelStore({ cwd: agentDir, agentDir });
    await store.write({ provider: "aspen", id: "qwen4-35b-a3b" });
    await store.write({ provider: "openai-codex", id: "gpt-5.2-codex" });
    expect(store.read()).toEqual({ provider: "openai-codex", model: "gpt-5.2-codex" });
  });
});
