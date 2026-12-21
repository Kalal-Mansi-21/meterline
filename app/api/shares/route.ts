import { NextResponse } from "next/server";
import { enforceRouteLimits } from "@/lib/rate-limit";
import { ShareSnapshotSchema } from "@/lib/schema";
import { saveShareSnapshot } from "@/lib/storage";

export async function POST(request: Request) {
  const rateLimit = enforceRouteLimits(request, {
    routeName: "shares",
    perIp: { limit: 30, windowMs: 10 * 60_000 },
    globalCap: { limit: 1_000, windowMs: 24 * 3_600_000 },
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Too many share links created. Please wait ${rateLimit.retryAfterSeconds}s and try again.`,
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

  const parsed = ShareSnapshotSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue =
      parsed.error.issues[0]?.message ?? "Invalid workload snapshot.";
    return NextResponse.json(
      { ok: false, error: firstIssue },
      { status: 422 },
    );
  }

  const { snapshot, storage } = await saveShareSnapshot(
    parsed.data.lines,
    parsed.data.title,
  );

  return NextResponse.json(
    {
      ok: true,
      id: snapshot.id,
      path: `/r/${snapshot.id}`,
      storage,
      createdAt: snapshot.createdAt,
    },
    { status: 201 },
  );
}

