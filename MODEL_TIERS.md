# Meterline Model Tiers

Meterline organizes its 18-model catalog across 6 providers into three standardized tiers (`flagship`, `mid`, `small`) to power deterministic tier-downgrade recommendations and multi-model routing simulations.

## Tier Definitions

- **`flagship`**: Highest-reasoning, highest-cost models best reserved for complex synthesis, multi-step planning, and hard coding/analysis tasks.
- **`mid`**: Balanced cost-to-quality workhorse models suited for most production chat, RAG, extraction, and tool-calling workloads.
- **`small`**: Ultra-low-cost, low-latency models suited for classification, routing, tagging, short summarization, and high-volume preprocessing.

## 6-Provider × 3-Tier Matrix

| Provider | Flagship (`flagship`) | Mid-Tier (`mid`) | Small (`small`) |
| --- | --- | --- | --- |
| **OpenAI** (`openai`) | GPT-4.1 (`openai-gpt-4.1`) | GPT-4.1 mini (`openai-gpt-4.1-mini`) | GPT-4.1 nano (`openai-gpt-4.1-nano`) |
| **Anthropic** (`anthropic`) | Claude Opus 4 (`anthropic-claude-opus-4`) | Claude Sonnet 4 (`anthropic-claude-sonnet-4`) | Claude 3.5 Haiku (`anthropic-claude-3.5-haiku`) |
| **Google** (`google`) | Gemini 2.5 Pro (`google-gemini-2.5-pro`) | Gemini 2.5 Flash (`google-gemini-2.5-flash`) | Gemini 2.5 Flash-Lite (`google-gemini-2.5-flash-lite`) |
| **Mistral AI** (`mistral`) | Mistral Large (`mistral-large`) | Mistral Medium 3 (`mistral-medium-3`) | Mistral Small 3.1 (`mistral-small-3.1`) |
| **DeepSeek** (`deepseek`) | DeepSeek-R1 (`deepseek-r1`) | DeepSeek-V3 (`deepseek-v3`) | DeepSeek-V3 Lite (`deepseek-v3-lite`) |
| **Open-Weight** (`open_weight`) | Llama 3.3 70B Instruct (`open-weight-llama-3.3-70b`) | Qwen 2.5 32B Instruct (`open-weight-qwen-2.5-32b`) | Llama 3.1 8B Instruct (`open-weight-llama-3.1-8b`) |

## Downgrade Path Rules

In [`lib/models.ts`](./lib/models.ts) and [`lib/cost-engine.ts`](./lib/cost-engine.ts):

1. **`flagship` → `mid`** within the same provider.
2. **`mid` → `small`** within the same provider.
3. **`small` → none** (already at the lowest tier for that provider).

Downgrade savings are always evaluated using the workload's active caching and batching parameters against the line's post-optimization cost, ensuring downgrade savings never double-count caching, batching, or routing savings.
