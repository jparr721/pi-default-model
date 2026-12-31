import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getAgentDir, SettingsManager } from "@earendil-works/pi-coding-agent";
import type { ModelRef, StoredDefault } from "./model-choices.js";

export interface DefaultModelStore {
  read(): StoredDefault;
  write(ref: ModelRef): Promise<void>;
}

export interface DefaultModelStoreOptions {
  readonly cwd: string;
  /** Overrides the agent directory, for tests. Defaults to Pi's agent directory. */
  readonly agentDir?: string;
}

function resolveAgentDir(options: DefaultModelStoreOptions): string {
  return options.agentDir ?? getAgentDir();
}

/**
 * Read and write the persisted startup model through Pi's own settings manager, so the
 * settings file keeps its lock, merge and formatting behavior.
 */
export function createDefaultModelStore(options: DefaultModelStoreOptions): DefaultModelStore {
  return {
    read() {
      const manager = SettingsManager.create(options.cwd, resolveAgentDir(options));
      return {
        provider: manager.getDefaultProvider(),
        model: manager.getDefaultModel(),
      };
    },

    async write(ref) {
      const manager = SettingsManager.create(options.cwd, resolveAgentDir(options));
      manager.setDefaultModelAndProvider(ref.provider, ref.id);
      await manager.flush();

      const [error] = manager.drainErrors();
      if (error) {
        throw new Error(`Could not save the default model: ${error.error.message}`);
      }

      const persisted = readPersistedDefault(options);
      if (persisted.provider !== ref.provider || persisted.model !== ref.id) {
        throw new Error(
          `settings.json did not keep the new default model (found ${persisted.provider ?? "none"}/${persisted.model ?? "none"}).`,
        );
      }
    },
  };
}

/** Matches the path Pi's file settings storage uses for the global settings layer. */
function settingsPath(options: DefaultModelStoreOptions): string {
  return join(resolveAgentDir(options), "settings.json");
}

function readPersistedDefault(options: DefaultModelStoreOptions): StoredDefault {
  const path = settingsPath(options);
  if (!existsSync(path)) return { provider: undefined, model: undefined };
  const raw = JSON.parse(readFileSync(path, "utf8")) as {
    defaultProvider?: unknown;
    defaultModel?: unknown;
  };
  return {
    provider: typeof raw.defaultProvider === "string" ? raw.defaultProvider : undefined,
    model: typeof raw.defaultModel === "string" ? raw.defaultModel : undefined,
  };
}
