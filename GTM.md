# Meterline Go-To-Market (GTM) Strategy

## Target ICP (Ideal Customer Profile)

1. **Seed to Series B Engineering Leads & Founding Engineers** spending \$1,500–\$25,000/month across OpenAI, Anthropic, or Gemini who need to cut gross-margin drag before fundraising or board reviews.
2. **AI Product Managers & FinOps Owners** who currently maintain fragile Google Sheets to forecast token spend when shipping new RAG, agent, or summarization features.
3. **DevTools & AI Agency Builders** who quote monthly LLM infrastructure costs to clients and want shareable, auditable breakdowns (`/r/[id]`).

## Positioning & Core Wedge

- **Category:** Deterministic LLM API Cost Breakdown & Optimization Calculator
- **Core Differentiator:** Zero black-box LLM math. Every token bucket (uncached input, cached read, cache write, batch-eligible share, routing split) is partitioned deterministically with no double-counting, while optional plain-English intake removes spreadsheet friction.
- **Built-in Viral Loop:** Every results dashboard generates a short shareable link (`/r/[id]`) with a branded dynamic Open Graph preview card (`opengraph-image.tsx`) showing Baseline Spend, Optimized Spend, and Estimated Savings %—designed to unfurl cleanly in Slack, Linear, Notion, X, and LinkedIn.

## Distribution Channels (First 30 Days)

| Channel | Execution Playbook | Primary CTA |
| --- | --- | --- |
| **Developer Communities (HN, Reddit r/LocalLLaMA, r/LLMDevs, IndieHackers)** | Publish a concise "Show HN / Breakdown" post showing real math pitfalls (why teams double-count prompt caching + batching, and how much tier downgrades save). | Try the live calculator (no signup required) |
| **Slack / Engineering Channel Sharing (Organic PLG)** | Engineers paste `/r/[id]` links into `#eng-infra` or `#finance` when proposing model migrations (e.g., Opus → Sonnet or GPT-4.1 → mini). | "Edit in Calculator" on shared report |
| **Pricing Drop Alerts (Email Retention)** | Capture leads via the Results Dashboard ("Email me this cost breakdown & monthly pricing alerts") and send a crisp digest whenever one of the 6 providers cuts rates. | Re-run saved workload on new pricing |
| **Direct Discovery Outreach** | Conduct 3–10 live customer discovery calls (tracked in `CUSTOMER_CONVERSATIONS.md`) with AI startup engineers to validate highest-ROI features (CSV usage import, SDK telemetry, budget alerts). | 15-minute live walkthrough of their real bill |

## Monetization Path (Post-MVP)

- **Free Tier (Forever):** Unlimited manual calculations, 6-provider comparison matrix, shareable `/r/[id]` links, and monthly pricing alerts.
- **Pro / Team Tier (\$29–\$79/mo, future):** Direct provider usage CSV/API ingestion (OpenAI/Anthropic billing sync), multi-scenario version history, Slack spend-anomaly alerts, and PDF executive exports.

