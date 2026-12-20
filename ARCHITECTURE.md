# Meterline Architecture

## System Overview

Meterline is a Next.js App Router web application built around a strict separation between **untrusted natural-language parsing** and **deterministic financial computation**:

- **AI is an optional intake accelerator only.** It translates plain English into candidate `WorkloadLine` JSON, which must pass strict Zod validation before entering UI state.
- **All cost, savings, and downgrade math is 100% deterministic.** Every dollar figure is computed synchronously on the client (and testable in Node via Vitest) using `lib/cost-engine.ts` and `lib/models.ts` with zero LLM involvement.

## Component Boundaries

| Layer | Files | Responsibility |
| --- | --- | --- |
| **Model Catalog** | `lib/models.ts` | Single source of truth for 6 providers × 3 tiers (18 models), per-1M unit rates, batch discount percentages, and same-provider downgrade targets. |
| **Deterministic Cost Engine** | `lib/cost-engine.ts` | Pure TypeScript math: exclusive input token partitioning (uncached / cached read / cache write), batch discount strictly on `batchEligibleRate`, share-validated `routingSplit`, telescoping savings attribution, and downgrade projections. |
| **Shared Validation Schema** | `lib/schema.ts` | Zod schemas (`WorkloadLineSchema`, `IntakeRequestSchema`, `IntakeResponseSchema`) shared by `POST /api/intake` and client-side `localStorage` restoration. |
| **Plain-English AI Intake API** | `app/api/intake/route.ts`, `lib/intake-prompt.ts` | Server-side route reading `GEMINI_API_KEY` / `OPENAI_API_KEY` / `LLM_API_KEY`, requesting structured JSON, validating via Zod, and returning `{ fallback: true, error }` on any failure. |
| **Interactive Client UI** | `app/page.tsx`, `components/WorkloadForm.tsx` | Light-themed SaaS workspace with live KPI preview bar, plain-English intake box, manual workload row editor, one-click tier downgrade, and `localStorage` persistence via `useSyncExternalStore`. |
| **Verification Suite** | `tests/cost-engine.test.ts`, `tests/intake-schema.test.ts`, `.github/workflows/ci.yml` | Unit tests for cost invariants and Zod schema boundaries, enforced on every push/PR via GitHub Actions (`lint`, `typecheck`, `test`). |

## Data Flow

```mermaid
flowchart TD
    User["User (Plain-English Prompt or Manual Edits)"]

    User -->|"Plain-English text"| IntakeUI["AI Intake Box (WorkloadForm.tsx)"]
    User -->|"Sliders, dropdowns, token inputs"| ManualUI["Manual Workload Rows (WorkloadForm.tsx)"]

    IntakeUI -->|"POST /api/intake"| IntakeAPI["Intake API Route (app/api/intake/route.ts)"]
    IntakeAPI -->|"System prompt + 18-model catalog"| LLM["External LLM API (Gemini / OpenAI / Custom)"]
    LLM -->|"Structured JSON"| ZodCheck["Zod Validation (IntakeResponseSchema)"]

    ZodCheck -->|"Valid WorkloadLine[] + assumptions"| StateStore["Client State + localStorage (useSyncExternalStore)"]
    ZodCheck -->|"Missing key / error / schema fail"| FallbackBanner["Graceful Fallback Banner"]
    FallbackBanner -->|"Guides user"| ManualUI

    ManualUI -->|"Add / edit / duplicate / downgrade"| StateStore
    StateStore -->|"WorkloadLine[]"| CostEngine["Deterministic Cost Engine (lib/cost-engine.ts)"]
    Catalog["18-Model Catalog (lib/models.ts)"] --> CostEngine
    CostEngine -->|"Monthly/Annual Spend, Savings Breakdown, Downgrades"| PreviewBar["Live Cost Preview Bar & Row Summaries"]
```

## Key Design Invariants

1. **Zero double-counting:** Input tokens are partitioned once into mutually exclusive `uncachedInputTokens + cachedReadTokens + cacheWriteTokens = monthlyInputTokens`. Savings follow a strict telescoping waterfall (`baseline → routing → caching → batching → downgrade`).
2. **Fail-safe intake:** Missing environment keys or malformed LLM responses never block or crash the calculator.
3. **Resilient persistence:** Browser `localStorage` data is re-validated through `WorkloadLineSchema` on read so schema updates or corrupted entries fall back cleanly.
