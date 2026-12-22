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
| **Shared Validation Schema** | `lib/schema.ts` | Zod schemas (`WorkloadLineSchema`, `IntakeRequestSchema`, `IntakeResponseSchema`, `LeadCaptureSchema`, `ShareSnapshotSchema`) shared by all API routes and client-side `localStorage` restoration. |
| **Plain-English AI Intake API** | `app/api/intake/route.ts`, `lib/intake-prompt.ts` | Server-side route reading `GEMINI_API_KEY` / `OPENAI_API_KEY` / `LLM_API_KEY`, requesting structured JSON, normalizing harmless quirks, validating via Zod, retrying once on transient errors, and returning `{ fallback: true, error }` on any failure. |
| **Interactive Client UI** | `app/page.tsx`, `components/WorkloadForm.tsx`, `lib/workload-store.ts` | Light-themed workspace with live KPI preview bar, plain-English intake box, manual workload row editor, one-click tier downgrade, and `localStorage` persistence via `useSyncExternalStore`. |
| **Results Dashboard** | `app/results/page.tsx`, `components/ResultsDashboard.tsx` | KPI cards, Recharts charts (baseline vs. optimized, savings by lever), line-by-line table, 6-provider × 3-tier comparison matrix, share link and lead capture. |
| **Shareable Reports** | `app/api/shares/route.ts`, `app/r/[id]/page.tsx`, `app/r/[id]/opengraph-image.tsx` | Persists a workload snapshot under a short ID, renders a read-only dashboard, and generates a dynamic `next/og` social preview card. |
| **Lead Capture** | `app/api/leads/route.ts` | Zod-validated email + workload snapshot; stored in Supabase (or local fallback) and emailed via Resend (or logged fallback). |
| **Abuse Protection** | `lib/rate-limit.ts` | In-memory per-IP window limits plus a global request cap on `/api/intake`, `/api/leads`, and `/api/shares`. |
| **Storage Adapter** | `lib/storage.ts` | Supabase REST persistence with local temp-file fallback; Resend delivery with console-log fallback. |
| **Verification Suite** | `tests/cost-engine.test.ts`, `tests/intake-schema.test.ts`, `tests/leads-and-rate-limit.test.ts`, `.github/workflows/ci.yml` | 15 unit tests covering cost invariants, Zod schema boundaries, lead/share schemas, and rate limiting, enforced on every push/PR via GitHub Actions (`lint`, `typecheck`, `test`). |

## Data Flow

```mermaid
flowchart TD
    User["User (Plain-English Prompt or Manual Edits)"]

    User -->|"Plain-English text"| IntakeUI["AI Intake Box (WorkloadForm.tsx)"]
    User -->|"Sliders, dropdowns, token inputs"| ManualUI["Manual Workload Rows (WorkloadForm.tsx)"]

    IntakeUI -->|"POST /api/intake"| IntakeAPI["Intake API Route (rate limited)"]
    IntakeAPI -->|"System prompt + 18-model catalog"| LLM["External LLM API (Gemini / OpenAI / Custom)"]
    LLM -->|"Structured JSON"| ZodCheck["Zod Validation (IntakeResponseSchema)"]

    ZodCheck -->|"Valid WorkloadLine[] + assumptions"| StateStore["Client State + localStorage (useSyncExternalStore)"]
    ZodCheck -->|"Missing key / error / schema fail"| FallbackBanner["Graceful Fallback Banner"]
    FallbackBanner -->|"Guides user"| ManualUI

    ManualUI -->|"Add / edit / duplicate / downgrade"| StateStore
    StateStore -->|"WorkloadLine[]"| CostEngine["Deterministic Cost Engine (lib/cost-engine.ts)"]
    Catalog["18-Model Catalog (lib/models.ts)"] --> CostEngine
    CostEngine -->|"Spend, Savings Breakdown, Downgrades"| PreviewBar["Live Cost Preview Bar"]

    PreviewBar -->|"View Full Results Dashboard"| Results["/results Dashboard (Recharts, 6x3 matrix)"]
    Results -->|"POST /api/shares"| SharesAPI["Shares API (rate limited)"]
    Results -->|"POST /api/leads"| LeadsAPI["Leads API (rate limited)"]
    SharesAPI --> Storage["lib/storage.ts (Supabase or local fallback)"]
    LeadsAPI --> Storage
    LeadsAPI --> Email["Resend email (or logged fallback)"]
    Storage --> SharedPage["/r/[id] read-only dashboard + dynamic OG image"]
```

## Key Design Invariants

1. **Zero double-counting:** Input tokens are partitioned once into mutually exclusive `uncachedInputTokens + cachedReadTokens + cacheWriteTokens = monthlyInputTokens`. Savings follow a strict telescoping waterfall (`baseline → routing → caching → batching → downgrade`).
2. **Fail-safe intake:** Missing environment keys or malformed LLM responses never block or crash the calculator.
3. **Resilient persistence:** Browser `localStorage` data is re-validated through `WorkloadLineSchema` on read so schema updates or corrupted entries fall back cleanly.
4. **Cost-runaway protection:** Every route that can incur third-party cost (LLM, email, database writes) is guarded by per-IP and global caps.

## Known Limitations

- The rate limiter is **in-memory per server instance**, so on serverless platforms each instance keeps its own counters. It is a basic guard, not a distributed quota.
- Without Supabase configured, shares and leads fall back to a local temp directory, which is **ephemeral on Vercel**. Configure Supabase for durable shared links (see [`DEPLOYMENT.md`](./DEPLOYMENT.md)).
- Model prices are marked `// TODO: verify exact official pricing` until the checklist in [`PRICING_SOURCES.md`](./PRICING_SOURCES.md) is completed.
