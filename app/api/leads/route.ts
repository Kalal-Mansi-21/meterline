import { NextResponse } from "next/server";
import { analyzeWorkloadCosts } from "@/lib/cost-engine";
import { enforceRouteLimits } from "@/lib/rate-limit";
import { LeadCaptureSchema } from "@/lib/schema";
import { saveLeadRecord, sendLeadBreakdownEmail } from "@/lib/storage";

export async function POST(request: Request) {
  const rateLimit = enforceRouteLimits(request, {
    routeName: "leads",
    perIp: { limit: 10, windowMs: 10 * 60_000 },
    globalCap: { limit: 250, windowMs: 24 * 3_600_000 },
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error:
          rateLimit.reason === "global_request_cap"
            ? "Email report requests are temporarily capped. Please try again later."
            : `Too many requests. Please wait ${rateLimit.retryAfterSeconds}s before trying again.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload." },
      { status: 400 },
    );
  }

  const parsed = LeadCaptureSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue =
      parsed.error.issues[0]?.message ?? "Invalid lead submission.";
    return NextResponse.json(
      { ok: false, error: firstIssue },
      { status: 422 },
    );
  }

  const { email, company, lines, shareId } = parsed.data;
  const analysis = analyzeWorkloadCosts(lines);

  const { lead, storage } = await saveLeadRecord({
    email,
    company,
    shareId,
    lines,
    baselineMonthlyCost: analysis.totalBaselineMonthlyCost,
    optimizedMonthlyCost: analysis.totalOptimizedMonthlyCost,
    monthlySavings: analysis.totalMonthlySavings,
  });

  const origin =
    request.headers.get("origin") ||
    process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "") ||
    "";
  const shareUrl =
    shareId && origin ? `${origin}/r/${encodeURIComponent(shareId)}` : undefined;

  const delivery = await sendLeadBreakdownEmail(email, analysis, shareUrl);

  return NextResponse.json(
    {
      ok: true,
      leadId: lead.id,
      storage,
      emailSent: delivery.sent,
      emailProvider: delivery.provider,
      message: delivery.sent
        ? `Sent your cost breakdown to ${email}. You'll also receive monthly pricing alerts.`
        : `Saved your cost breakdown request for ${email}. Email delivery is running in local log mode until RESEND_API_KEY is configured.`,
    },
    { status: 200 },
  );
}

