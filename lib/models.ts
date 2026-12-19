export type ProviderId =
  | "openai"
  | "anthropic"
  | "google"
  | "mistral"
  | "deepseek"
  | "open_weight";

export type ModelTier = "flagship" | "mid" | "small";

export interface ModelPricing {
  id: string;
  provider: ProviderId;
  tier: ModelTier;
  name: string;
  /** USD per 1M uncached input tokens */
  inputPer1M: number;
  /** USD per 1M output tokens */
  outputPer1M: number;
  /** USD per 1M cached input read tokens */
  cachedReadPer1M: number;
  /** USD per 1M cache write tokens */
  cacheWritePer1M: number;
  /** Percentage discount (0-100) applied to batch-eligible requests */
  batchDiscountPct: number;
  officialSourceUrl: string;
}

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google (Gemini)",
  mistral: "Mistral AI",
  deepseek: "DeepSeek",
  open_weight: "Open-Weight (Together AI)",
};

export const PROVIDER_PRICING_URLS: Record<ProviderId, string> = {
  openai: "https://openai.com/api/pricing/",
  anthropic: "https://www.anthropic.com/pricing",
  google: "https://ai.google.dev/gemini-api/docs/pricing",
  mistral: "https://mistral.ai/pricing",
  deepseek: "https://api-docs.deepseek.com/quick_start/pricing",
  open_weight: "https://www.together.ai/pricing",
};

export const MODELS: readonly ModelPricing[] = [
  // OpenAI
  {
    id: "openai-gpt-4.1",
    provider: "openai",
    tier: "flagship",
    name: "GPT-4.1",
    inputPer1M: 2.0, // TODO: verify exact official pricing
    outputPer1M: 8.0, // TODO: verify exact official pricing
    cachedReadPer1M: 0.5, // TODO: verify exact official pricing
    cacheWritePer1M: 2.0, // TODO: verify exact official pricing
    batchDiscountPct: 50, // TODO: verify exact official pricing
    officialSourceUrl: PROVIDER_PRICING_URLS.openai,
  },
  {
    id: "openai-gpt-4.1-mini",
    provider: "openai",
    tier: "mid",
    name: "GPT-4.1 mini",
    inputPer1M: 0.4, // TODO: verify exact official pricing
    outputPer1M: 1.6, // TODO: verify exact official pricing
    cachedReadPer1M: 0.1, // TODO: verify exact official pricing
    cacheWritePer1M: 0.4, // TODO: verify exact official pricing
    batchDiscountPct: 50, // TODO: verify exact official pricing
    officialSourceUrl: PROVIDER_PRICING_URLS.openai,
  },
  {
    id: "openai-gpt-4.1-nano",
    provider: "openai",
    tier: "small",
    name: "GPT-4.1 nano",
    inputPer1M: 0.1, // TODO: verify exact official pricing
    outputPer1M: 0.4, // TODO: verify exact official pricing
    cachedReadPer1M: 0.025, // TODO: verify exact official pricing
    cacheWritePer1M: 0.1, // TODO: verify exact official pricing
    batchDiscountPct: 50, // TODO: verify exact official pricing
    officialSourceUrl: PROVIDER_PRICING_URLS.openai,
  },

  // Anthropic
  {
    id: "anthropic-claude-opus-4",
    provider: "anthropic",
    tier: "flagship",
    name: "Claude Opus 4",
    inputPer1M: 15.0, // TODO: verify exact official pricing
    outputPer1M: 75.0, // TODO: verify exact official pricing
    cachedReadPer1M: 1.5, // TODO: verify exact official pricing
    cacheWritePer1M: 18.75, // TODO: verify exact official pricing
    batchDiscountPct: 50, // TODO: verify exact official pricing
    officialSourceUrl: PROVIDER_PRICING_URLS.anthropic,
  },
  {
    id: "anthropic-claude-sonnet-4",
    provider: "anthropic",
    tier: "mid",
    name: "Claude Sonnet 4",
    inputPer1M: 3.0, // TODO: verify exact official pricing
    outputPer1M: 15.0, // TODO: verify exact official pricing
    cachedReadPer1M: 0.3, // TODO: verify exact official pricing
    cacheWritePer1M: 3.75, // TODO: verify exact official pricing
    batchDiscountPct: 50, // TODO: verify exact official pricing
    officialSourceUrl: PROVIDER_PRICING_URLS.anthropic,
  },
  {
    id: "anthropic-claude-3.5-haiku",
    provider: "anthropic",
    tier: "small",
    name: "Claude 3.5 Haiku",
    inputPer1M: 0.8, // TODO: verify exact official pricing
    outputPer1M: 4.0, // TODO: verify exact official pricing
    cachedReadPer1M: 0.08, // TODO: verify exact official pricing
    cacheWritePer1M: 1.0, // TODO: verify exact official pricing
    batchDiscountPct: 50, // TODO: verify exact official pricing
    officialSourceUrl: PROVIDER_PRICING_URLS.anthropic,
  },

  // Google (Gemini)
  {
    id: "google-gemini-2.5-pro",
    provider: "google",
    tier: "flagship",
    name: "Gemini 2.5 Pro",
    inputPer1M: 1.25, // TODO: verify exact official pricing
    outputPer1M: 10.0, // TODO: verify exact official pricing
    cachedReadPer1M: 0.3125, // TODO: verify exact official pricing
    cacheWritePer1M: 1.25, // TODO: verify exact official pricing
    batchDiscountPct: 50, // TODO: verify exact official pricing
    officialSourceUrl: PROVIDER_PRICING_URLS.google,
  },
  {
    id: "google-gemini-2.5-flash",
    provider: "google",
    tier: "mid",
    name: "Gemini 2.5 Flash",
    inputPer1M: 0.3, // TODO: verify exact official pricing
    outputPer1M: 2.5, // TODO: verify exact official pricing
    cachedReadPer1M: 0.075, // TODO: verify exact official pricing
    cacheWritePer1M: 0.3, // TODO: verify exact official pricing
    batchDiscountPct: 50, // TODO: verify exact official pricing
    officialSourceUrl: PROVIDER_PRICING_URLS.google,
  },
  {
    id: "google-gemini-2.5-flash-lite",
    provider: "google",
    tier: "small",
    name: "Gemini 2.5 Flash-Lite",
    inputPer1M: 0.1, // TODO: verify exact official pricing
    outputPer1M: 0.4, // TODO: verify exact official pricing
    cachedReadPer1M: 0.025, // TODO: verify exact official pricing
    cacheWritePer1M: 0.1, // TODO: verify exact official pricing
    batchDiscountPct: 50, // TODO: verify exact official pricing
    officialSourceUrl: PROVIDER_PRICING_URLS.google,
  },

  // Mistral AI
  {
    id: "mistral-large",
    provider: "mistral",
    tier: "flagship",
    name: "Mistral Large",
    inputPer1M: 2.0, // TODO: verify exact official pricing
    outputPer1M: 6.0, // TODO: verify exact official pricing
    cachedReadPer1M: 2.0, // TODO: verify exact official pricing
    cacheWritePer1M: 2.0, // TODO: verify exact official pricing
    batchDiscountPct: 50, // TODO: verify exact official pricing
    officialSourceUrl: PROVIDER_PRICING_URLS.mistral,
  },
  {
    id: "mistral-medium-3",
    provider: "mistral",
    tier: "mid",
    name: "Mistral Medium 3",
    inputPer1M: 0.4, // TODO: verify exact official pricing
    outputPer1M: 2.0, // TODO: verify exact official pricing
    cachedReadPer1M: 0.4, // TODO: verify exact official pricing
    cacheWritePer1M: 0.4, // TODO: verify exact official pricing
    batchDiscountPct: 50, // TODO: verify exact official pricing
    officialSourceUrl: PROVIDER_PRICING_URLS.mistral,
  },
  {
    id: "mistral-small-3.1",
    provider: "mistral",
    tier: "small",
    name: "Mistral Small 3.1",
    inputPer1M: 0.1, // TODO: verify exact official pricing
    outputPer1M: 0.3, // TODO: verify exact official pricing
    cachedReadPer1M: 0.1, // TODO: verify exact official pricing
    cacheWritePer1M: 0.1, // TODO: verify exact official pricing
    batchDiscountPct: 50, // TODO: verify exact official pricing
    officialSourceUrl: PROVIDER_PRICING_URLS.mistral,
  },

  // DeepSeek
  {
    id: "deepseek-r1",
    provider: "deepseek",
    tier: "flagship",
    name: "DeepSeek-R1",
    inputPer1M: 0.55, // TODO: verify exact official pricing
    outputPer1M: 2.19, // TODO: verify exact official pricing
    cachedReadPer1M: 0.14, // TODO: verify exact official pricing
    cacheWritePer1M: 0.55, // TODO: verify exact official pricing
    batchDiscountPct: 0, // TODO: verify exact official pricing
    officialSourceUrl: PROVIDER_PRICING_URLS.deepseek,
  },
  {
    id: "deepseek-v3",
    provider: "deepseek",
    tier: "mid",
    name: "DeepSeek-V3",
    inputPer1M: 0.27, // TODO: verify exact official pricing
    outputPer1M: 1.1, // TODO: verify exact official pricing
    cachedReadPer1M: 0.07, // TODO: verify exact official pricing
    cacheWritePer1M: 0.27, // TODO: verify exact official pricing
    batchDiscountPct: 0, // TODO: verify exact official pricing
    officialSourceUrl: PROVIDER_PRICING_URLS.deepseek,
  },
  {
    id: "deepseek-v3-lite",
    provider: "deepseek",
    tier: "small",
    name: "DeepSeek-V3 Lite",
    inputPer1M: 0.14, // TODO: verify exact official pricing
    outputPer1M: 0.28, // TODO: verify exact official pricing
    cachedReadPer1M: 0.035, // TODO: verify exact official pricing
    cacheWritePer1M: 0.14, // TODO: verify exact official pricing
    batchDiscountPct: 0, // TODO: verify exact official pricing
    officialSourceUrl: PROVIDER_PRICING_URLS.deepseek,
  },

  // Open-Weight (Serverless Hosting Reference: Together AI)
  {
    id: "open-weight-llama-3.3-70b",
    provider: "open_weight",
    tier: "flagship",
    name: "Llama 3.3 70B Instruct",
    inputPer1M: 0.88, // TODO: verify exact official pricing
    outputPer1M: 0.88, // TODO: verify exact official pricing
    cachedReadPer1M: 0.88, // TODO: verify exact official pricing
    cacheWritePer1M: 0.88, // TODO: verify exact official pricing
    batchDiscountPct: 50, // TODO: verify exact official pricing
    officialSourceUrl: PROVIDER_PRICING_URLS.open_weight,
  },
  {
    id: "open-weight-qwen-2.5-32b",
    provider: "open_weight",
    tier: "mid",
    name: "Qwen 2.5 32B Instruct",
    inputPer1M: 0.4, // TODO: verify exact official pricing
    outputPer1M: 0.4, // TODO: verify exact official pricing
    cachedReadPer1M: 0.4, // TODO: verify exact official pricing
    cacheWritePer1M: 0.4, // TODO: verify exact official pricing
    batchDiscountPct: 50, // TODO: verify exact official pricing
    officialSourceUrl: PROVIDER_PRICING_URLS.open_weight,
  },
  {
    id: "open-weight-llama-3.1-8b",
    provider: "open_weight",
    tier: "small",
    name: "Llama 3.1 8B Instruct",
    inputPer1M: 0.18, // TODO: verify exact official pricing
    outputPer1M: 0.18, // TODO: verify exact official pricing
    cachedReadPer1M: 0.18, // TODO: verify exact official pricing
    cacheWritePer1M: 0.18, // TODO: verify exact official pricing
    batchDiscountPct: 50, // TODO: verify exact official pricing
    officialSourceUrl: PROVIDER_PRICING_URLS.open_weight,
  },
] as const;

export const MODEL_MAP: ReadonlyMap<string, ModelPricing> = new Map(
  MODELS.map((model) => [model.id, model]),
);

export function getModelById(modelId: string): ModelPricing {
  const model = MODEL_MAP.get(modelId);
  if (!model) {
    throw new Error(`Unknown modelId: "${modelId}"`);
  }
  return model;
}

export function getModelsByProvider(provider: ProviderId): ModelPricing[] {
  return MODELS.filter((model) => model.provider === provider);
}

const NEXT_LOWER_TIER: Record<ModelTier, ModelTier | null> = {
  flagship: "mid",
  mid: "small",
  small: null,
};

export function getDowngradeTarget(model: ModelPricing): ModelPricing | null {
  const targetTier = NEXT_LOWER_TIER[model.tier];
  if (!targetTier) {
    return null;
  }
  return (
    MODELS.find(
      (candidate) =>
        candidate.provider === model.provider && candidate.tier === targetTier,
    ) ?? null
  );
}
