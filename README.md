# Meterline

**Deterministic LLM API cost breakdown & optimization engine across 6 providers.**

**Live Demo:** https://meterline-liart.vercel.app

[![CI](https://github.com/Kalal-Mansi-21/meterline/actions/workflows/ci.yml/badge.svg)](https://github.com/Kalal-Mansi-21/meterline/actions/workflows/ci.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6)
![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4)
![Vitest](https://img.shields.io/badge/Vitest-17%2F17_passing-6E9F18)

---

## What It Does & How It Works

Meterline turns raw monthly LLM usage into an auditable cost breakdown across **6 providers (18 models)** and quantifies exact savings from **prompt caching**, **batch APIs**, **multi-tier routing**, and **same-provider model downgrades**.

```text
1. Input Workload            2. Deterministic Cost Engine        3. Actionable Savings
Plain-English AI intake  ──▶ Zero LLM math, zero double-     ──▶ Dashboard, charts, 6x3 provider
OR manual workload rows      counting, validated token           matrix, downgrade suggestions,
(Zod-validated JSON)         partitions & batch discounts        shareable report links
```

> **Core Architectural Rule:** AI is used strictly as an optional plain-English-to-JSON intake parser (`POST /api/intake`), guarded by Zod schema validation and a graceful manual fallback. **100% of cost, savings, and downgrade math runs deterministically in [`lib/cost-engine.ts`](./lib/cost-engine.ts).**

---

## Shipped Features

- **6 Provider Suites / 18 Models ([`lib/models.ts`](./lib/models.ts)):** Standardized `flagship`, `mid`, and `small` tiers across **OpenAI**, **Anthropic**, **Google Gemini**, **Mistral AI**, **DeepSeek**, and **Open-Weight (Together AI)** with official pricing source URLs.
- **Deterministic Cost Engine ([`lib/cost-engine.ts`](./lib/cost-engine.ts)):**
  - Partitions input tokens into mutually exclusive **uncached input**, **cached read**, and **cache write** buckets to prevent double-counting.
  - Applies provider batch API discounts strictly to the `batchEligibleRate` fraction of tokens.
  - Supports weighted `routingSplit` across multiple models and throws explicitly if shares deviate from `1.0 ± 1e-4`.
  - Computes non-overlapping telescoping savings (`routing` → `caching` → `batching` → `downgrade`) and same-provider downgrade suggestions (`flagship → mid → small`).
- **Plain-English AI Intake ([`app/api/intake/route.ts`](./app/api/intake/route.ts)):**
  - Defaults to **`gemini-3.5-flash-lite`** with strict `responseSchema` enum constraints (supports `GEMINI_API_KEY`, `OPENAI_API_KEY`, or `LLM_API_KEY`).
  - Normalizes harmless LLM JSON quirks via `normalizeRawIntakePayload()`, retries once on transient `429`/`5xx`, validates strictly with `IntakeResponseSchema.safeParse()`, and falls back cleanly to manual mode without crashing.
- **Manual Workload Form & Live Preview ([`components/WorkloadForm.tsx`](./components/WorkloadForm.tsx)):** Add/duplicate/remove rows, provider + model selectors, token inputs, cache-hit and batch-eligible sliders, `localStorage` persistence, live monthly/annual spend, and one-click **Apply Downgrade**.
- **Results Dashboard (`/results`, [`components/ResultsDashboard.tsx`](./components/ResultsDashboard.tsx)):** KPI cards, **Recharts** visualizations (baseline vs. optimized per workload, savings by lever), a line-by-line breakdown table, and a **6-provider × 3-tier comparison matrix** that re-prices your exact workload on all 18 models.
- **Lead Capture + Abuse Protection ([`app/api/leads/route.ts`](./app/api/leads/route.ts), [`lib/rate-limit.ts`](./lib/rate-limit.ts)):** Zod-validated email capture with Supabase storage and Resend email (both optional, with local/log fallbacks), plus in-memory per-IP and global request caps on all three API routes.
- **Shareable Report URLs (`/r/[id]`, [`app/api/shares/route.ts`](./app/api/shares/route.ts)):** Read-only dashboards with an **Edit in Calculator** clone action and dynamic **`next/og`** social preview images ([`opengraph-image.tsx`](./app/r/%5Bid%5D/opengraph-image.tsx)).

---

## API Endpoint Summary

All routes are rate limited (per IP and globally) and return `429` with a `Retry-After` header when exceeded.

| Endpoint | Method | Request Body | Success Response | Failure / Fallback Response |
| --- | --- | --- | --- | --- |
| `/api/intake` | `POST` | `{ "prompt": string }` | `200` `{ "fallback": false, "providerUsed": "gemini" \| "openai" \| "custom", "lines": WorkloadLine[], "assumptions"?: string[] }` | `200` / `422` / `429` `{ "fallback": true, "error": string }` |
| `/api/leads` | `POST` | `{ "email": string, "company"?: string, "lines": WorkloadLine[], "shareId"?: string }` | `200` `{ "ok": true, "leadId": string, "storage": "supabase" \| "local", "emailSent": boolean, "message": string }` | `400` / `422` / `429` `{ "ok": false, "error": string }` |
| `/api/shares` | `POST` | `{ "lines": WorkloadLine[], "title"?: string }` | `201` `{ "ok": true, "id": string, "path": "/r/<id>", "storage": "supabase" \| "local", "createdAt": string }` | `400` / `422` / `429` `{ "ok": false, "error": string }` |

See [`PROMPTS.md`](./PROMPTS.md) for the intake system prompt, alias mapping rules, and fallback status matrix.

---

## Verified Test Results & Quality Checks

All checks pass locally and lint, typecheck, and tests run automatically on every push/PR via [GitHub Actions CI](./.github/workflows/ci.yml):

| Check | Command | Status | Scope |
| --- | --- | --- | --- |
| **Lint** | `npm run lint` | Passing (exit `0`) | ESLint + `eslint-config-next` (Core Web Vitals & TypeScript) |
| **Typecheck** | `npm run typecheck` | Passing (exit `0`) | Strict TypeScript (`tsc --noEmit`) |
| **Unit Tests** | `npm test` | **17 / 17 passing** (3 files) | 6 cost-engine ([`tests/cost-engine.test.ts`](./tests/cost-engine.test.ts)) + 5 intake schema ([`tests/intake-schema.test.ts`](./tests/intake-schema.test.ts)) + 6 lead/share/rate-limit/stateless share ([`tests/leads-and-rate-limit.test.ts`](./tests/leads-and-rate-limit.test.ts)) |
| **Production Build** | `npm run build` | Passing (exit `0`) | Next.js 16 Turbopack build of all routes (`/`, `/results`, `/r/[id]`, OG image, 3 API routes) |

### Sample Verified Calculations
| Workload Example | Monthly Volume & Rates | Baseline | Optimized | Downgrade Suggestion |
| --- | --- | --- | --- | --- |
| **Support Bot** (`openai-gpt-4.1`) | `50M` in / `10M` out · `40%` cache · `0%` batch | `$180.00/mo` | `$150.00/mo` (`-$30.00` cache) | `GPT-4.1 mini` → `$30.00/mo` (`-$120.00/mo`) |
| **Internal RAG Pipeline** (`deepseek-v3`) | `80M` in / `5M` out · `0%` cache · `30%` batch | `$27.10/mo` | `$27.10/mo` (`0%` batch discount) | `DeepSeek-V3 Lite` → `$12.60/mo` (`-$14.50/mo`) |

> Prices in `lib/models.ts` are marked `// TODO: verify exact official pricing`; see [`PRICING_SOURCES.md`](./PRICING_SOURCES.md) for the verification checklist.

---

## Quick Start (Local Setup)

```bash
git clone https://github.com/Kalal-Mansi-21/meterline.git
cd meterline
npm install
npm run dev        # http://localhost:3000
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

> **No API key required to try Meterline:** If no key is set, `/api/intake` returns a calm inline fallback banner and the full manual calculator, dashboard, and deterministic cost engine work out of the box.

### Verify

```bash
npm run lint       # ESLint
npm run typecheck  # TypeScript
npm test           # Vitest (17 tests)
npm run build      # Production build
```

---

## Deployment (Vercel)

**Production URL:** https://meterline-liart.vercel.app

Import the repo into Vercel (Next.js is auto-detected) and set any of these environment variables. Everything is optional; see [`DEPLOYMENT.md`](./DEPLOYMENT.md) for step-by-step instructions and the Supabase SQL schema.

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Plain-English intake (`gemini-3.5-flash-lite`) |
| `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` | Durable storage for `/r/[id]` shares and leads (tables `meterline_shares`, `meterline_leads`) |
| `RESEND_API_KEY` | Emails the cost breakdown to captured leads |
| `NEXT_PUBLIC_APP_URL` | Base URL used in emailed share links |

---

## Project Structure & Documentation

```text
meterline/
├── app/
│   ├── api/
│   │   ├── intake/route.ts   # POST /api/intake (Gemini/OpenAI structured extraction + fallback)
│   │   ├── leads/route.ts    # POST /api/leads (lead capture + email)
│   │   └── shares/route.ts   # POST /api/shares (shareable snapshot)
│   ├── results/page.tsx      # Results dashboard
│   ├── r/[id]/               # Shared read-only dashboard + opengraph-image.tsx
│   ├── globals.css, layout.tsx, page.tsx
├── components/
│   ├── WorkloadForm.tsx      # Live preview bar, AI intake box & manual workload editor
│   └── ResultsDashboard.tsx  # KPI cards, Recharts charts, tables, provider matrix, lead capture
├── lib/
│   ├── models.ts             # 6 providers × 3 tiers (18 models) pricing catalog
│   ├── cost-engine.ts        # 100% deterministic cost, savings & downgrade math
│   ├── schema.ts             # Shared Zod validation schemas
│   ├── intake-prompt.ts      # Catalog-grounded system prompt builder
│   ├── workload-store.ts     # localStorage store + formatters
│   ├── rate-limit.ts         # Per-IP and global request caps
│   └── storage.ts            # Supabase / Resend adapters with local fallbacks
├── tests/                    # 3 Vitest files (17 tests)
└── .github/workflows/ci.yml  # GitHub Actions CI (lint, typecheck, test on Node 22)
```

### Documentation
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — System overview, AI vs. deterministic boundaries, Mermaid data flow
- [`PROMPTS.md`](./PROMPTS.md) — Intake system prompt, JSON schema, alias mappings, fallback behavior
- [`MODEL_TIERS.md`](./MODEL_TIERS.md) — 6-provider × 3-tier model matrix and downgrade rules
- [`PRICING_SOURCES.md`](./PRICING_SOURCES.md) — Official provider pricing URLs and verification status
- [`DEPLOYMENT.md`](./DEPLOYMENT.md) — Vercel steps, environment variables, Supabase SQL schema
- [`GTM.md`](./GTM.md) — ICP, positioning, and distribution plan
- [`UNIT_ECONOMICS.md`](./UNIT_ECONOMICS.md) — Cost-to-serve model and abuse controls
- [`LANDING_COPY.md`](./LANDING_COPY.md) — Hero, value pillars, and microcopy
- [`METRICS.md`](./METRICS.md) — North star, funnel, and reliability metrics
- [`BUILD_LOG.md`](./BUILD_LOG.md) — Chronological daily engineering log
- [`CUSTOMER_CONVERSATIONS.md`](./CUSTOMER_CONVERSATIONS.md) — 3 real customer discovery interviews and synthesis
