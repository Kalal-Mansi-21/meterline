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
