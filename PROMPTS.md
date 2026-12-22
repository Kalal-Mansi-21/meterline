# Meterline AI Intake Prompts & Fallback Strategy

Meterline uses an LLM in **strictly one place**: `POST /api/intake` (`app/api/intake/route.ts`), which translates a user's plain-English workload description into structured `WorkloadLine[]` JSON. **All dollar calculations, savings attribution, and downgrade projections remain 100% deterministic in `lib/cost-engine.ts`.**

## System Prompt (`lib/intake-prompt.ts`)

`buildIntakeSystemPrompt()` dynamically injects all 18 catalog models from `lib/models.ts` (`modelId`, `providerId`, `tier`, `name`) so the parser can only reference valid catalog IDs.

Key prompt instructions:
1. **Extraction only, zero math:** Explicitly forbids calculating prices, monthly dollar spend, or savings percentages.
2. **Strict catalog grounding:** Must emit exact `modelId` and matching `providerId` values from the 18-model catalog.
3. **Alias normalization with transparency:** Maps common user names (e.g., `GPT-4o` → `openai-gpt-4.1`, `Claude 3.5 Sonnet` → `anthropic-claude-sonnet-4`, `Gemini Flash` → `google-gemini-2.5-flash`) and logs each mapping in `assumptions[]`.
4. **Unit normalization:** Converts daily volumes to monthly totals (`× 30`), converts percentages (e.g., `40% cached`) into decimals (`0.4`), and defaults unmentioned optimization rates to `0`.
5. **Routing split integrity:** Omits `routingSplit` unless the user describes traffic splitting across multiple models; when present, shares must sum to `1.0`.

## Structured JSON Schema (`lib/schema.ts`)

Every response from the upstream LLM is stripped of optional Markdown code fences, parsed with `JSON.parse`, and validated through `IntakeResponseSchema.safeParse()`:

```json
{
  "lines": [
    {
      "id": "support-bot",
      "name": "Customer Support Bot",
      "providerId": "openai",
      "modelId": "openai-gpt-4.1",
      "monthlyInputTokens": 50000000,
      "monthlyOutputTokens": 10000000,
      "cacheHitRate": 0.4,
      "batchEligibleRate": 0
    }
  ],
  "assumptions": [
    "Mapped GPT-4o to openai-gpt-4.1 as the closest OpenAI flagship model."
  ]
}
```

Validation invariants enforced by `WorkloadLineSchema`:
- `providerId` ∈ 6 supported providers and matches `MODEL_MAP.get(modelId).provider`.
- `modelId` ∈ 18 catalog models.
- `monthlyInputTokens`, `monthlyOutputTokens` are finite numbers `>= 0`.
- `cacheHitRate`, `batchEligibleRate` are finite numbers in `[0, 1]`.
- Optional `routingSplit` shares are in `[0, 1]` and sum to `1.0 ± 1e-4`.

## Provider Resolution & Environment Variables

`POST /api/intake` checks environment variables in priority order:
1. `GEMINI_API_KEY` (optional override: `GEMINI_MODEL`, default `gemini-3.5-flash-lite`)
2. `OPENAI_API_KEY` (optional override: `OPENAI_MODEL`, default `gpt-4.1-mini`)
3. `LLM_API_KEY` (optional overrides: `LLM_BASE_URL`, `LLM_MODEL`)

## Graceful Fallback Strategy

The intake endpoint **never crashes the UI** and never exposes raw stack traces or API keys:

| Failure Mode | HTTP Status | JSON Response | UI Behavior |
| --- | --- | --- | --- |
| Empty / invalid request body | `422` | `{ fallback: true, error: "..." }` | Shows calm inline banner guiding user to enter text or use manual rows |
| No API key configured in env | `200` | `{ fallback: true, error: "AI intake is currently offline..." }` | Shows calm inline banner; manual calculator remains 100% functional |
| Upstream API timeout / HTTP error | `200` | `{ fallback: true, error: "We couldn't reach the AI parser..." }` | Preserves existing manual rows and points user to manual controls |
| Non-JSON or Zod schema mismatch | `422` | `{ fallback: true, error: "The parsed workload didn't match..." }` | Rejects malformed data before touching state; directs user to manual form |
| Per-IP or global rate limit exceeded | `429` | `{ fallback: true, error: "Too many AI parse requests..." }` + `Retry-After` header | Shows calm inline banner; manual calculator is unaffected |

## Reliability Hardening

- **Payload normalization:** `normalizeRawIntakePayload()` removes harmless quirks (`routingSplit: []` or `null`, `cacheWriteRate: null`, blank assumptions) before strict Zod validation. Invalid splits, numbers, and models are still rejected.
- **Automatic retry:** One retry (1.5s backoff) on transient upstream `429` / `500` / `502` / `503` / `504` responses.
- **Gemini structured output:** Requests pass a `responseSchema` with `enum` constraints for `providerId` and `modelId`, and thinking-model `thought` parts are ignored when extracting JSON.
- **Server logging:** Upstream errors, non-JSON responses, and Zod issues are logged server-side with `console.error("[/api/intake] ...")` (never the API key).
- **Rate limiting:** 20 requests/min per IP and 300 requests/hour globally (`lib/rate-limit.ts`).

