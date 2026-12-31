import type { Api, Model } from "@earendil-works/pi-ai";

export interface FakeModelOptions {
  readonly provider: string;
  readonly id: string;
  readonly name?: string;
  readonly reasoning?: boolean;
  readonly contextWindow?: number;
  readonly input?: number;
  readonly output?: number;
  readonly label?: string;
}

export function fakeModel(options: FakeModelOptions): Model<Api> {
  return {
    id: options.id,
    name: options.name ?? options.id,
    api: "openai-completions",
    provider: options.provider,
    baseUrl: "https://example.invalid/v1",
    input: ["text"],
    cost: {
      input: options.input ?? 0,
      output: options.output ?? 0,
      cacheRead: 0,
      cacheWrite: 0,
    },
    reasoning: options.reasoning ?? false,
    contextWindow: options.contextWindow ?? 200_000,
    maxTokens: 8_192,
    label: options.label,
  };
}
