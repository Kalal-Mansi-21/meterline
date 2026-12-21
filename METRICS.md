# Meterline Metrics & Instrumentation Plan

## North Star Metric

**Weekly Shared or Exported Optimization Reports** — count of unique sessions that generate a shareable `/r/[id]` snapshot (`POST /api/shares`) or request an emailed breakdown (`POST /api/leads`). This directly measures whether engineers trust the numbers enough to act on or share them with their team.

## Funnel & Activation Metrics

| Stage | Metric | Definition / Event | Initial 30-Day Target |
| --- | --- | --- | --- |
| **Acquisition** | Unique Calculator Visitors | Unique visitors landing on `/` or `/r/[id]` | 500+ visitors |
| **Activation (Input)** | Workload Completion Rate | % of visitors who run `/api/intake` OR edit a manual workload slider/input | ≥ 45% |
| **Activation (Value)** | Dashboard View Rate | % of active calculator users who click through to `/results` | ≥ 50% |
| **Conversion (Share)** | Share Link Creation Rate | `POST /api/shares` calls ÷ `/results` views | ≥ 15% |
| **Conversion (Lead)** | Email Lead Capture Rate | `POST /api/leads` submissions ÷ `/results` views | ≥ 8% |
| **Viral Loop** | Shared Report Clone Rate | % of `/r/[id]` visitors who click "Edit in Calculator" | ≥ 20% |

## Engineering & Reliability Guardrail Metrics

| Metric | Target | How It Is Measured / Enforced |
| --- | --- | --- |
| **AI Intake Schema Pass Rate** | ≥ 95% | Valid `IntakeResponseSchema.safeParse()` ÷ total non-fallback `/api/intake` calls |
| **AI Intake Fallback Safety** | 100% non-crashing | Every missing-key, `429`, `5xx`, or malformed JSON response returns `{ fallback: true, error }` |
| **Deterministic Engine Test Coverage** | 100% green on CI | Automated `npm run lint`, `npm run typecheck`, and `npm test` on every push/PR to `main` |
| **Rate-Limit Protection** | 0 runaway bill incidents | `lib/rate-limit.ts` per-IP + global request caps active on `/api/intake`, `/api/leads`, `/api/shares` |
| **Pricing Freshness** | Verified monthly | `Last Verified` dates tracked in [`PRICING_SOURCES.md`](./PRICING_SOURCES.md) |

