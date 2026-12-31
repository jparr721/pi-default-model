import type { Api, Model } from "@earendil-works/pi-ai";
import { fuzzyFilter } from "@earendil-works/pi-tui";

/** A model identified the way Pi settings store it. */
export interface ModelRef {
  readonly provider: string;
  readonly id: string;
}

/** One row in the default-model picker. */
export interface ModelChoice extends ModelRef {
  readonly name: string;
  /** One-line summary shown under the list: context window, price, reasoning. */
  readonly detail: string;
  /** Text the fuzzy filter matches against. */
  readonly searchText: string;
}

/** The configured startup model, as stored in settings.json. */
export interface StoredDefault {
  readonly provider: string | undefined;
  readonly model: string | undefined;
}

export const MODEL_KEY_SEPARATOR = "::";

export function modelKey(ref: ModelRef): string {
  return `${ref.provider}${MODEL_KEY_SEPARATOR}${ref.id}`;
}

export function parseModelKey(key: string): ModelRef | undefined {
  const index = key.indexOf(MODEL_KEY_SEPARATOR);
  if (index <= 0) return undefined;
  const provider = key.slice(0, index);
  const id = key.slice(index + MODEL_KEY_SEPARATOR.length);
  if (!id) return undefined;
  return { provider, id };
}

export function formatContextWindow(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return "unknown context";
  if (tokens >= 1_000_000) {
    const millions = tokens / 1_000_000;
    return `${Number.isInteger(millions) ? millions : millions.toFixed(1)}M ctx`;
  }
  return `${Math.round(tokens / 1000)}k ctx`;
}

function formatRate(rate: number): string {
  if (rate === 0) return "0";
  if (rate < 0.01) return rate.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  return rate.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

export function formatCost(model: Pick<Model<Api>, "cost">): string {
  const input = model.cost.input;
  const output = model.cost.output;
  if (input === 0 && output === 0) return "free";
  return `$${formatRate(input)}/$${formatRate(output)} per Mtok`;
}

export function describeModel(model: Model<Api>): string {
  const parts = [formatContextWindow(model.contextWindow), formatCost(model)];
  if (model.reasoning) parts.push("reasoning");
  if (model.label) parts.push(model.label);
  return parts.join(" · ");
}

export function toChoices(models: readonly Model<Api>[]): ModelChoice[] {
  return models.map((model) => ({
    provider: model.provider,
    id: model.id,
    name: model.name || model.id,
    detail: describeModel(model),
    searchText: `${model.provider} ${model.id} ${model.name}`.toLowerCase(),
  }));
}

export function orderChoices(
  choices: readonly ModelChoice[],
  keys: { readonly currentKey?: string; readonly defaultKey?: string },
): ModelChoice[] {
  const weight = (choice: ModelChoice): number => {
    const key = modelKey(choice);
    if (key === keys.currentKey) return 0;
    if (key === keys.defaultKey) return 1;
    return 2;
  };

  return [...choices].sort((left, right) => {
    const byWeight = weight(left) - weight(right);
    if (byWeight !== 0) return byWeight;
    const byProvider = left.provider.localeCompare(right.provider);
    if (byProvider !== 0) return byProvider;
    return left.id.localeCompare(right.id);
  });
}

export function filterChoices(choices: readonly ModelChoice[], query: string): ModelChoice[] {
  const trimmed = query.trim();
  if (!trimmed) return [...choices];
  return fuzzyFilter([...choices], trimmed, (choice) => choice.searchText);
}

export function formatStoredDefault(stored: StoredDefault): string {
  if (!stored.provider || !stored.model) {
    return "no default model configured; Pi chooses automatically at startup";
  }
  return `${stored.provider}/${stored.model}`;
}

/**
 * Resolve a user-typed model spec against the available models.
 * Accepts `provider/id`, and a bare `id` when exactly one model matches.
 */
export function resolveModelSpec(
  choices: readonly ModelChoice[],
  spec: string,
):
  | { readonly ok: true; readonly choice: ModelChoice }
  | { readonly ok: false; readonly reason: string } {
  const trimmed = spec.trim();
  if (!trimmed) return { ok: false, reason: "Empty model name." };

  const exact = choices.find((choice) => trimmed === `${choice.provider}/${choice.id}`);
  if (exact) return { ok: true, choice: exact };

  const lower = trimmed.toLowerCase();
  const byId = choices.filter((choice) => choice.id.toLowerCase() === lower);
  if (byId.length === 1) {
    const [choice] = byId;
    if (choice) return { ok: true, choice };
  }
  if (byId.length > 1) {
    const providers = byId.map((choice) => choice.provider).join(", ");
    return { ok: false, reason: `"${trimmed}" exists on several providers (${providers}).` };
  }

  if (choices.length === 0) {
    return { ok: false, reason: "No models are available. Run /login to add a provider." };
  }
  return { ok: false, reason: `Unknown model "${trimmed}". Run /default-model to pick one.` };
}
