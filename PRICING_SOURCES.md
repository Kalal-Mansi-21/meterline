# Meterline Pricing Sources

All unit token rates in [`lib/models.ts`](./lib/models.ts) are tracked against official provider pricing pages. Rates currently marked with `// TODO: verify exact official pricing` in code are pending a live verification pass against each provider's latest published schedule.

| Provider | Provider ID | Official Pricing URL | Prompt Caching Notes | Batch API Notes | Last Verified |
| --- | --- | --- | --- | --- | --- |
| OpenAI | `openai` | https://openai.com/api/pricing/ | Cached input reads discounted; cache writes billed at standard input rate | Batch API offers 50% discount on eligible async workloads | Pending verification (2026-12-19) |
| Anthropic | `anthropic` | https://www.anthropic.com/pricing | Cached input reads up to 90% off; 5-min cache writes carry a 1.25× write surcharge | Message Batches API offers 50% discount | Pending verification (2026-12-19) |
| Google (Gemini) | `google` | https://ai.google.dev/gemini-api/docs/pricing | Context caching discounts cached input reads | Gemini Batch API offers 50% discount | Pending verification (2026-12-19) |
| Mistral AI | `mistral` | https://mistral.ai/pricing | Standard input rates used until dedicated prompt-cache pricing is verified | Batch API offers 50% discount | Pending verification (2026-12-19) |
| DeepSeek | `deepseek` | https://api-docs.deepseek.com/quick_start/pricing | Automatic disk context caching discounts cache-hit input tokens | No standard async batch API discount (`0%`) | Pending verification (2026-12-19) |
| Open-Weight (Together AI) | `open_weight` | https://www.together.ai/pricing | Reference serverless hosting pricing; standard input rate used for cache buckets | Together Batch API offers 50% discount | Pending verification (2026-12-19) |

## Verification Checklist
- [ ] Confirm standard input and output per-1M token rates for all 18 models.
- [ ] Confirm prompt cache read discounts and cache write surcharges/TTLs per provider.
- [ ] Confirm Batch API discount percentages and model eligibility per provider.
- [ ] Update the `Last Verified` column and remove `// TODO: verify exact official pricing` comments once verified.
