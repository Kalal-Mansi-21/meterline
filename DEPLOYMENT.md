# Meterline Deployment Guide (Vercel)

Meterline runs fully without any external service: manual mode and all cost math work with zero configuration. Each integration below is optional and degrades gracefully.

## 1. Deploy on Vercel

1. Push the repo to GitHub (already at `https://github.com/Kalal-Mansi-21/meterline`).
2. In Vercel, choose **Add New → Project** and import the repository. Framework preset: **Next.js** (auto-detected).
3. Keep defaults (`npm install`, `npm run build`). Node 22 is recommended to match CI.
4. Add the environment variables below under **Settings → Environment Variables** (Production and Preview as needed).
5. Deploy. After the first deploy, set `NEXT_PUBLIC_APP_URL` to the production URL and redeploy so emailed share links use the right domain.

Alternatively with the CLI: `npx vercel` for a preview, `npx vercel --prod` for production.

## 2. Environment Variables

| Variable | Required? | Purpose | If missing |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Optional (recommended) | Plain-English intake via `gemini-3.5-flash-lite` (override with `GEMINI_MODEL`) | `/api/intake` returns a fallback banner; manual form still works |
| `OPENAI_API_KEY` | Optional | Alternative intake provider (`OPENAI_MODEL`, default `gpt-4.1-mini`) | Skipped |
| `LLM_API_KEY` | Optional | OpenAI-compatible intake provider (`LLM_BASE_URL`, `LLM_MODEL`) | Skipped |
| `SUPABASE_URL` | Optional (needed for durable shares/leads) | Supabase project URL | Falls back to local temp files (ephemeral on Vercel) |
| `SUPABASE_SERVICE_ROLE_KEY` | Optional (with `SUPABASE_URL`) | Server-side key for REST inserts and reads | Same as above |
| `RESEND_API_KEY` | Optional | Sends the emailed cost breakdown | Email is logged to the server console instead |
| `RESEND_FROM_EMAIL` | Optional | Sender, e.g. `Meterline <reports@yourdomain.com>` | Defaults to `onboarding@resend.dev` |
| `NEXT_PUBLIC_APP_URL` | Optional | Base URL used in emailed share links | Uses the request `Origin` header |

> **Security:** `SUPABASE_SERVICE_ROLE_KEY` and all API keys are server-only. Never prefix them with `NEXT_PUBLIC_`, and never commit `.env.local` (already gitignored).

Intake provider priority is `GEMINI_API_KEY` → `OPENAI_API_KEY` → `LLM_API_KEY`; set only the one you want.

## 3. Supabase Schema

Run this in the Supabase **SQL Editor**:

```sql
create table if not exists public.meterline_shares (
  id          text primary key,
  title       text not null,
  lines       jsonb not null,
  created_at  timestamptz not null default now()
);

create table if not exists public.meterline_leads (
  id                      text primary key,
  email                   text not null,
  company                 text,
  share_id                text,
  lines                   jsonb not null,
  baseline_monthly_cost   double precision not null,
  optimized_monthly_cost  double precision not null,
  monthly_savings         double precision not null,
  created_at              timestamptz not null default now()
);

create index if not exists meterline_leads_email_idx on public.meterline_leads (email);
create index if not exists meterline_leads_created_idx on public.meterline_leads (created_at desc);

-- The app only uses the service role key from server routes.
-- Enable RLS with no public policies so the anon key can never read leads.
alter table public.meterline_shares enable row level security;
alter table public.meterline_leads  enable row level security;
```

The service role key bypasses RLS, so server routes keep working while direct anon access stays blocked.

## 4. Post-Deploy Smoke Test

1. Open the site, edit a workload, and confirm the live preview updates.
2. Click **Parse Workload** (if `GEMINI_API_KEY` is set) and confirm rows populate; otherwise confirm the calm fallback banner.
3. Open `/results`, click **Copy Share Link**, then open the `/r/[id]` link in a private window.
4. Paste the share link into Slack or an OG debugger to confirm the preview card renders.
5. Submit the lead form and confirm a row appears in `meterline_leads` (and an email arrives if Resend is configured).

## 5. Known Limitations

- Rate limits are in-memory per serverless instance (a basic guard, not a distributed quota). For stricter limits, add a shared store such as Upstash Redis.
- Without Supabase, shared links live in an ephemeral temp directory and may disappear between deployments or cold starts.
- Prices in `lib/models.ts` still carry `// TODO: verify exact official pricing`; complete the checklist in [`PRICING_SOURCES.md`](./PRICING_SOURCES.md) before presenting figures as official.

