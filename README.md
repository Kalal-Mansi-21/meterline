# Meterline

**Deterministic LLM API cost breakdown & optimization engine across 6 providers.**

[![CI](https://github.com/Kalal-Mansi-21/meterline/actions/workflows/ci.yml/badge.svg)](https://github.com/Kalal-Mansi-21/meterline/actions/workflows/ci.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6)
![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4)
![Vitest](https://img.shields.io/badge/Vitest-11%2F11_passing-6E9F18)

---

## What It Does & How It Works

Meterline turns raw monthly LLM usage into an auditable cost breakdown across **6 providers (18 models)** and quantifies exact savings from **prompt caching**, **batch APIs**, **multi-tier routing**, and **same-provider model downgrades**.

```text
1. Input Workload            2. Deterministic Cost Engine        3. Actionable Savings
Plain-English AI intake  ──▶ Zero LLM math, zero double-     ──▶ Monthly / annual spend,
OR manual workload rows      counting, validated token           savings waterfall & 1-click
(Zod-validated JSON)         partitions & batch discounts        tier downgrade suggestions
```

> **Core Architectural Rule:** AI is used strictly as an optional plain-English-to-JSON intake parser (`POST /api/intake`), guarded by Zod schema validation and a graceful manual fallback. **100% of cost, savings, and downgrade math runs deterministically in [`lib/cost-engine.ts`](./lib/cost-engine.ts).**

---

## Key Features

### Implemented (Days 1–2)
- **6 Provider Suites / 18 Models ([`lib/models.ts`](./lib/models.ts)):** Standardized `flagship`, `mid`, and `small` tiers across **OpenAI**, **Anthropic**, **Google Gemini**, **Mistral AI**, **DeepSeek**, and **Open-Weight (Together AI)** with official pricing source URLs.
- **Deterministic Cost Engine ([`lib/cost-engine.ts`](./lib/cost-engine.ts)):**
  - Partitions input tokens into mutually exclusive **uncached input**, **cached read**, and **cache write** buckets to prevent double-counting.
  - Applies provider batch API discounts strictly to the `batchEligibleRate` fraction of tokens.
  - Supports weighted `routingSplit` across multiple models and throws explicitly if shares deviate from `1.0 ± 1e-4`.
  - Computes non-overlapping telescoping savings (`routing` → `caching` → `batching` → `downgrade`) and same-provider downgrade suggestions (`flagship → mid → small`).
- **Plain-English AI Intake ([`app/api/intake/route.ts`](./app/api/intake/route.ts)):**
  - Defaults to **`gemini-3.5-flash-lite`** with strict `responseSchema` enum constraints (supports `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `LLM_API_KEY`).
  - Normalizes harmless LLM JSON quirks via `normalizeRawIntakePayload()`, performs **1 automatic retry** on transient `429`/`5xx` responses, validates strictly with `IntakeResponseSchema.safeParse()`, and falls back cleanly to manual mode without crashing.
- **Interactive Light-Themed UI ([`components/WorkloadForm.tsx`](./components/WorkloadForm.tsx)):**
  - Plain-English prompt box with clickable example chips and transparent assumption notes.
  - Manual workload rows (add, duplicate, remove, 6-provider + filtered 18-model selectors, monthly input/output token inputs, 0–100% cache hit and batch-eligible sliders) persisted automatically in `localStorage`.
  - Live Cost Preview Bar showing real-time monthly/annual spend, active savings breakdown, and one-click **Apply Downgrade**.

### Coming Next (Day 3)
- Interactive Results Dashboard & Recharts cost/savings visualizations
- Lead capture / report export workflow
- Shareable Open Graph (OG) scenario URLs

---

## API Endpoint Summary

| Endpoint | Method | Request Body | Success Response (`200`) | Fallback Response (`200` / `422`) |
| --- | --- | --- | --- | --- |
| `/api/intake` | `POST` | `{ "prompt": string }` | `{ "fallback": false, "providerUsed": "gemini" \| "openai" \| "custom", "lines": WorkloadLine[], "assumptions"?: string[] }` | `{ "fallback": true, "error": "<user-friendly message>" }` |

See [`PROMPTS.md`](./PROMPTS.md) for the exact system prompt, alias mapping rules, and fallback status matrix.

---

## Verified Test Results & Quality Checks

All checks pass locally and run automatically on every push/PR via [GitHub Actions CI](./.github/workflows/ci.yml):

| Check | Command | Status | Scope |
| --- | --- | --- | --- |
| **Lint** | `npm run lint` | Passing (exit `0`) | ESLint + `eslint-config-next` (Core Web Vitals & TypeScript) |
| **Typecheck** | `npm run typecheck` | Passing (exit `0`) | Strict TypeScript (`tsc --noEmit`) |
| **Unit Tests** | `npm test` | **11 / 11 passing** | 6 cost-engine tests ([`tests/cost-engine.test.ts`](./tests/cost-engine.test.ts)) + 5 schema tests ([`tests/intake-schema.test.ts`](./tests/intake-schema.test.ts)) |

### Sample Verified Calculations
| Workload Example | Monthly Volume & Rates | Baseline | Optimized | Downgrade Suggestion |
| --- | --- | --- | --- | --- |
| **Support Bot** (`openai-gpt-4.1`) | `50M` in / `10M` out · `40%` cache · `0%` batch | `$180.00/mo` | `$150.00/mo` (`-$30.00` cache) | `GPT-4.1 mini` → `$30.00/mo` (`-$120.00/mo`) |
| **Internal RAG Pipeline** (`deepseek-v3`) | `80M` in / `5M` out · `0%` cache · `30%` batch | `$27.10/mo` | `$27.10/mo` (`0%` batch discount) | `DeepSeek-V3 Lite` → `$12.60/mo` (`-$14.50/mo`) |

---

## Quick Start (Local Setup)

```bash
git clone https://github.com/Kalal-Mansi-21/meterline.git
cd meterline
npm install
```

### Optional: Enable Live Plain-English AI Intake
Create a `.env.local` file in the project root with **one** provider key (checked in priority order):

```env
# Option 1 (recommended — defaults to gemini-3.5-flash-lite; optional GEMINI_MODEL)
GEMINI_API_KEY=your_gemini_api_key

# Option 2 (defaults to gpt-4.1-mini; optional OPENAI_MODEL)
OPENAI_API_KEY=your_openai_api_key

# Option 3 (OpenAI-compatible endpoint; optional LLM_BASE_URL and LLM_MODEL)
LLM_API_KEY=your_llm_api_key
```

> **No API key required to try Meterline:** If no key is set, `/api/intake` returns a calm inline fallback banner and the full manual calculator + live deterministic cost engine work immediately out of the box.

### Run Locally & Verify

```bash
npm run dev        # Start Next.js dev server on http://localhost:3000
npm run lint       # Run ESLint
npm run typecheck  # Run TypeScript check
npm test           # Run Vitest unit test suite
```

---

## Project Structure & Documentation

```text
meterline/
├── app/
│   ├── api/intake/route.ts   # POST /api/intake (Gemini/OpenAI structured extraction + fallback)
│   ├── globals.css           # Light-themed Tailwind v4 styles
│   ├── layout.tsx            # Root layout & Geist fonts
│   └── page.tsx              # Main Meterline entry page
├── components/
│   └── WorkloadForm.tsx      # Live Cost Preview Bar, AI intake box & manual workload editor
├── lib/
│   ├── models.ts             # 6 providers × 3 tiers (18 models) pricing catalog
│   ├── cost-engine.ts        # 100% deterministic cost, savings & downgrade math
│   ├── schema.ts             # Shared Zod validation schemas
│   └── intake-prompt.ts      # Catalog-grounded system prompt builder
├── tests/
│   ├── cost-engine.test.ts   # 6 deterministic cost-engine unit tests
│   └── intake-schema.test.ts # 5 Zod schema & workload validation tests
└── .github/workflows/ci.yml  # GitHub Actions CI (lint, typecheck, test on Node 22)
```

### Documentation
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — System overview, strict AI vs. deterministic boundaries, and Mermaid data flow diagram
- [`PROMPTS.md`](./PROMPTS.md) — AI intake system prompt, structured JSON schema, alias mappings, and fallback behavior
- [`MODEL_TIERS.md`](./MODEL_TIERS.md) — 6-provider × 3-tier model matrix and downgrade path rules
- [`PRICING_SOURCES.md`](./PRICING_SOURCES.md) — Official provider pricing URLs and verification status
- [`BUILD_LOG.md`](./BUILD_LOG.md) — Chronological daily engineering progress and verification notes
- [`CUSTOMER_CONVERSATIONS.md`](./CUSTOMER_CONVERSATIONS.md) — Customer discovery interview template
