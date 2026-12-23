# Meterline Build Log

## Day 1 — 2026-12-19

### Summary
Completed the Day 1 foundation for **Meterline**: installed all runtime and test dependencies, built the 18-model pricing catalog and deterministic cost calculation engine, added a 6-case Vitest unit test suite, and documented pricing sources and tier mappings.

### What Was Built
- **Project Dependencies & Tooling**
  - Installed Next.js, React, Tailwind CSS v4, TypeScript, and ESLint dependencies and generated `package-lock.json` for reproducible CI (`npm ci`).
  - Added `lucide-react` and `zod` as runtime dependencies, and `vitest` and `@types/node` as devDependencies.
  - Verified `package.json` scripts: `test` (`vitest run`), `test:watch` (`vitest`), `typecheck` (`tsc --noEmit`), and `lint` (`eslint`).
- **Model Pricing Catalog (`lib/models.ts`)**
  - Defined `ProviderId`, `ModelTier`, and `ModelPricing` types plus lookup and tier-downgrade helpers.
  - Populated 18 models across 6 providers (`openai`, `anthropic`, `google`, `mistral`, `deepseek`, `open_weight`) covering `flagship`, `mid`, and `small` tiers, with `// TODO: verify exact official pricing` markers for upcoming live pricing verification.
- **Deterministic Cost Engine (`lib/cost-engine.ts`)**
  - Implemented 100% deterministic math with zero LLM calls and strict input validation.
  - Partitioned monthly input tokens into mutually exclusive `uncachedInputTokens`, `cachedReadTokens`, and `cacheWriteTokens` buckets to eliminate input double-counting.
  - Applied provider batch discounts strictly to the `batchEligibleRate` fraction of tokens.
  - Added weighted `routingSplit` support with explicit error throwing when shares deviate from `1.0` beyond `1e-4`.
  - Implemented telescoping savings attribution (`routing`, `caching`, `batching`, and non-overlapping same-provider `downgrade` suggestions) plus monthly and annual spend rollups.
- **Documentation**
  - Created `PRICING_SOURCES.md` tracking official pricing URLs and verification status across all 6 providers.
  - Created `MODEL_TIERS.md` documenting the 6 × 3 model tier matrix and downgrade path rules.

### Testing & Verification
- Added 6 Vitest unit tests in `tests/cost-engine.test.ts` covering:
  1. Baseline input/output pricing with zero optimizations.
  2. Cache hit/read/write token partitioning without double-counting.
  3. Batch discount applied strictly to the batch-eligible fraction.
  4. Weighted multi-tier routing split and invalid share error handling.
  5. Combined caching + batching + downgrade savings bounds (non-negative and never exceeding baseline).
  6. Zero-token edge case returning `$0` with no `NaN`.
- Verified `npm run lint`, `npm run typecheck`, and `npm test` all pass with exit code `0`.

---

## Day 2 — 2026-12-20

### Summary
Built the shared Zod validation layer, the plain-English AI intake API with graceful fallback, a clean light-themed interactive workload calculator UI with `localStorage` persistence and real-time cost preview, schema validation unit tests, and Day 2 architecture/prompt documentation.

### What Was Built
- **Shared Zod Validation Schema (`lib/schema.ts`)**
  - Defined `ProviderIdSchema`, `ModelIdSchema`, `RoutingSplitEntrySchema`, `WorkloadLineSchema`, `IntakeRequestSchema`, and `IntakeResponseSchema` grounded directly in the 18-model catalog (`lib/models.ts`).
  - Added cross-field refinements ensuring `providerId` matches the chosen `modelId`, `cacheHitRate + cacheWriteRate <= 1.0`, and `routingSplit` shares sum to `1.0 ± 1e-4`.
- **Plain-English AI Intake API (`app/api/intake/route.ts`, `lib/intake-prompt.ts`)**
  - Implemented `POST /api/intake` supporting `GEMINI_API_KEY`, `OPENAI_API_KEY`, and `LLM_API_KEY` (in priority order) with strict JSON-mode requests and `IntakeResponseSchema.safeParse()` verification.
  - Added graceful `{ fallback: true, error }` responses whenever no API key is configured, the upstream provider fails, or output fails schema validation—keeping the UI completely resilient.
- **Light-Themed Interactive UI (`components/WorkloadForm.tsx`, `app/page.tsx`, `app/globals.css`, `app/layout.tsx`)**
  - Built a minimalist white-card SaaS workspace with a 4-card Live Cost Preview Bar powered directly by `analyzeWorkloadCosts()` (zero LLM math), including a one-click Apply Downgrade action.
  - Added the Plain-English AI Intake Box with clickable example prompt chips, loading states, assumption display, and calm inline fallback banners.
  - Built manual workload row management (add, duplicate, remove, 6-provider + filtered 18-model dropdowns, monthly input/output token fields, 0–100% cache hit & batch-eligible sliders) with automatic `localStorage` persistence via `useSyncExternalStore`.
- **Documentation**
  - Created `PROMPTS.md` documenting the intake system prompt, JSON schema, and fallback behavior.
  - Created `ARCHITECTURE.md` with component boundaries and a Mermaid data flow diagram.
  - Created a blank `CUSTOMER_CONVERSATIONS.md` template ready for real user discovery interviews.

### Key Decisions
- Kept `lib/intake-prompt.ts` separate from `app/api/intake/route.ts` to respect Next.js App Router route export constraints.
- Used `useSyncExternalStore` with referential snapshot caching and Zod re-validation for `localStorage` persistence to avoid React 19 hydration mismatches and `setState`-in-`useEffect` lint issues.
- Removed the default dark-mode media override in `app/globals.css` so the light-themed SaaS aesthetic stays consistent across OS preferences.

### Testing & Verification
- Added 4 Vitest schema tests in `tests/intake-schema.test.ts` (bringing the suite to 10 passing tests across 2 test files) covering valid AI JSON parsing, out-of-range/unknown/mismatched fields, invalid `routingSplit` sums, and blank names / cache partition overflow.
- Verified `npm run lint`, `npm run typecheck`, and `npm test` all pass with exit code `0`.

---

## Day 3 — 2026-12-21

### Summary
Completed the visual Results Dashboard with Recharts interactive charts and a 6-provider comparison matrix, added Zod-validated lead capture and shareable snapshot APIs with in-memory IP + global rate limiting, built dynamic Open Graph preview cards for `/r/[id]`, and authored the Day 3 GTM, unit economics, landing copy, and metrics docs.

### What Was Built
- **Visual Results Dashboard (`app/results/page.tsx`, `components/ResultsDashboard.tsx`, `lib/workload-store.ts`)**
  - Extracted the reactive `localStorage` workload store and currency/token formatters into `lib/workload-store.ts` shared across `/` and `/results`.
  - Installed `recharts` and built two responsive charts: **Baseline vs. Optimized Spend by Workload** (grouped bar chart) and **Monthly Savings by Optimization Lever** (horizontal bar chart covering caching, batching, routing, and downgrade).
  - Added 4 KPI summary cards (baseline spend, optimized spend, total estimated savings `$`/`%`, top optimization lever), a **Line-by-Line Breakdown Table**, and a **Side-by-Side 6-Provider × 3-Tier Comparison Matrix** highlighting the lowest-cost model per tier.
  - Added a **"View Full Results Dashboard →"** CTA in the Live Cost Preview Bar on `app/page.tsx` (`components/WorkloadForm.tsx`).
- **Lead Capture, Storage & Abuse Protection (`lib/rate-limit.ts`, `lib/storage.ts`, `app/api/leads/route.ts`, `app/api/intake/route.ts`)**
  - Added `LeadCaptureSchema` and `ShareSnapshotSchema` to `lib/schema.ts`.
  - Implemented `lib/rate-limit.ts` providing per-IP window limits and global rolling request caps across `/api/intake`, `/api/leads`, and `/api/shares`.
  - Implemented `lib/storage.ts` supporting Supabase REST persistence (`SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`) and Resend email delivery (`RESEND_API_KEY`) with zero-config local temp-store and console-log fallbacks for local development.
- **Shareable Public URLs & Dynamic OG Images (`app/api/shares/route.ts`, `app/r/[id]/page.tsx`, `app/r/[id]/opengraph-image.tsx`)**
  - Built `POST /api/shares` returning short 8-character IDs and `/r/[id]` read-only Results Dashboard pages with an **"Edit in Calculator"** clone action and **"Copy Share Link"** button.
  - Built dynamic `1200×630` Open Graph PNG cards using Next.js `ImageResponse` (`next/og`) displaying total monthly baseline spend, optimized spend, and estimated savings %.
- **Day 3 Strategy & Launch Docs**
  - Created `GTM.md`, `UNIT_ECONOMICS.md`, `LANDING_COPY.md`, and `METRICS.md`.

### Testing & Verification
- Added 4 Vitest unit tests in `tests/leads-and-rate-limit.test.ts` covering `LeadCaptureSchema`, `ShareSnapshotSchema`, per-IP rate-limit windowing/reset, and global request-cap enforcement (15 total passing tests across 3 test files).
- Verified `npm run lint`, `npm run typecheck`, and `npm test` all pass with exit code `0`.

---

## Day 4 — 2026-12-22

### Summary
Final polish and deployment readiness: audited every root Markdown doc, refreshed outdated architecture and prompt docs, added a Vercel deployment guide with the Supabase schema, and finalized the README for submission.

### What Was Done
- **Documentation audit:** Verified all relative links across `PRICING_SOURCES.md`, `MODEL_TIERS.md`, `PROMPTS.md`, `ARCHITECTURE.md`, `GTM.md`, `UNIT_ECONOMICS.md`, `LANDING_COPY.md`, `METRICS.md`, `BUILD_LOG.md`, and `README.md` resolve. `ARCHITECTURE.md` now covers the Day 3 components (dashboard, shares, leads, rate limiting, storage) with an updated Mermaid diagram and a Known Limitations section. `PROMPTS.md` now documents the `429` rate-limit response, payload normalization, retry, and structured-output hardening. `CUSTOMER_CONVERSATIONS.md` was left as the blank template (no interviews fabricated).
- **`DEPLOYMENT.md`:** Vercel steps, required vs. optional env vars, Supabase SQL for `meterline_shares` and `meterline_leads` (RLS enabled), post-deploy smoke test, and known limitations.
- **README:** Day 3 features moved to Shipped Features, API table covers `/api/intake`, `/api/leads`, `/api/shares`, test table shows 15/15 tests across 3 files plus a passing production build, and a Deployment (Vercel) section lists the env vars.

### 4-Day Build Recap
| Day | Focus | Outcome |
| --- | --- | --- |
| 1 | Catalog, cost engine, CI | 18-model catalog, deterministic engine, 6 tests |
| 2 | Schema, AI intake, form UI | Zod schemas, `/api/intake` with fallback, live calculator, 11 tests |
| 3 | Dashboard, leads, shares | Recharts dashboard, 6x3 matrix, rate limiting, `/r/[id]` + OG images, 15 tests |
| 4 | Docs and deployment | Deployment guide, refreshed docs, final README |

### Verification
- `npm run lint`, `npm run typecheck`, `npm test` (15/15 across 3 files), and `npm run build` all exit `0`.

### Submission Readiness / Remaining Manual Steps
- Deploy to Vercel and set env vars (see `DEPLOYMENT.md`); create the Supabase tables if durable shares are wanted.
- Fill in 3 real interviews in `CUSTOMER_CONVERSATIONS.md`.
- Verify provider prices against official pages and update `PRICING_SOURCES.md` (`Last Verified`).

---

## Day 5 — 2026-12-23

### Summary
Final submission wrap-up for **Meterline**: production deployment live on Vercel, peer user testing feedback resolved, 3 customer discovery interviews documented, and all checks green.

### Production & Final Updates
- **Live on Vercel:** Deployed at https://meterline-liart.vercel.app with `GEMINI_API_KEY` and `NEXT_PUBLIC_APP_URL` configured.
- **User Testing Fixes (from peer feedback):**
  - Filled dark progress track on range sliders (`eaf2b34`).
  - Stateless compressed shareable links (`s1_<deflate-base64url>`) for reliable `/r/[id]` and Open Graph rendering across Vercel serverless instances without Supabase (`6cada5f`).
  - Clean share banner UI hiding the raw long `/r/s1_...` URL behind **Copy Link** and **Open** buttons to prevent overflow (`fd64f6a`).
- **Customer Discovery:** Added 3 real user interviews and cross-interview synthesis in `CUSTOMER_CONVERSATIONS.md` (`7408099`).
- **Verification:** `npm run lint`, `npm run typecheck`, `npm test` (17/17 across 3 files), and `npm run build` all pass with exit code `0`.
