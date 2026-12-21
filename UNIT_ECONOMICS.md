# Meterline Unit Economics

## Infrastructure Cost Model (Per 1,000 Active Monthly Visitors)

Meterline is architected so that **100% of core calculation traffic runs client-side in the browser** (`lib/cost-engine.ts`), keeping server marginal cost near zero.

| Component | Provider / Service | Expected Usage (per 1k Visitors) | Estimated Variable Cost | Guardrails Built In |
| --- | --- | --- | --- | --- |
| **Hosting & Edge / SSR** | Vercel (Hobby / Pro) | ~5,000 page views + OG renders | \$0 (Hobby) / \$20 fixed (Pro) | Static/fast SSR; minimal server compute |
| **Plain-English AI Intake** | Gemini (`gemini-3.5-flash-lite`) | ~350 parse calls (~1,200 in / 250 out tokens each) | < \$0.10 per 1k visitors | Per-IP limit (20/min) + global cap (300/hr) + graceful manual fallback |
| **Snapshot & Lead Storage** | Supabase (Postgres Free / Pro) | ~200 shares + ~80 leads (~1 MB/mo) | \$0 (Free tier: 500 MB) | Per-IP & daily global request caps on `/api/shares` and `/api/leads` |
| **Transactional Email** | Resend (Free / Pro) | ~80 instant reports + monthly alerts | \$0 (Free tier: 3,000 emails/mo) | 10 req/10m per IP + 250/day global cap |
| **Total Variable COGS** | — | 1,000 monthly visitors | **< \$0.15 / 1k visitors** | Zero runaway API risk via `lib/rate-limit.ts` |

## Cost-to-Serve vs. Future SaaS Pricing

Assuming a future **Meterline Pro** tier at **\$39/month** (or \$390/year) for automated billing CSV/API sync, saved team scenarios, and Slack pricing alerts:

- **Target Gross Margin:** **> 92%** (variable LLM + DB + email COGS < \$3/seat/month even for heavy power users).
- **CAC Payback (PLG / Organic):** Near-zero paid CAC during initial developer-led launch via `/r/[id]` Open Graph sharing and pricing-alert email loop.
- **Breakeven Point:**
  - Fixed baseline stack once upgraded to paid tiers: Vercel Pro (\$20) + Supabase Pro (\$25) + Resend Pro (\$20) + domain (\$1) ≈ **\$66/month**.
  - **2 paying Pro teams** (\$78 MRR) cover 100% of fixed production infrastructure.

## Abuse & Cost-Runaway Controls

Implemented directly in [`lib/rate-limit.ts`](./lib/rate-limit.ts):
- `POST /api/intake`: 20 requests / minute / IP, 300 requests / hour global cap.
- `POST /api/leads`: 10 requests / 10 min / IP, 250 requests / day global cap.
- `POST /api/shares`: 30 requests / 10 min / IP, 1,000 requests / day global cap.
- If a cap is reached or an API key is unavailable, users are never blocked from the calculator—all deterministic pricing and comparison tables continue running locally in the browser.

