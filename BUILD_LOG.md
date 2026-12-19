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
