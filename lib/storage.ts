import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import type { CostAnalysisResult, WorkloadLine } from "@/lib/cost-engine";
import { ShareSnapshotSchema, WorkloadLineSchema } from "@/lib/schema";

export interface StoredShareSnapshot {
  id: string;
  title: string;
  lines: WorkloadLine[];
  createdAt: string;
}

export interface StoredLeadRecord {
  id: string;
  email: string;
  company?: string;
  shareId?: string;
  lines: WorkloadLine[];
  baselineMonthlyCost: number;
  optimizedMonthlyCost: number;
  monthlySavings: number;
  createdAt: string;
}

const LOCAL_STORE_DIR = path.join(os.tmpdir(), "meterline-dev-store");
const LOCAL_SHARES_FILE = path.join(LOCAL_STORE_DIR, "shares.json");
const LOCAL_LEADS_FILE = path.join(LOCAL_STORE_DIR, "leads.json");

function getSupabaseConfig(): { url: string; serviceRoleKey: string } | null {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceRoleKey) return null;
  return { url, serviceRoleKey };
}

function generateShortId(): string {
  return crypto
    .randomBytes(6)
    .toString("base64url")
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 8)
    .toLowerCase();
}

async function readLocalJsonMap<T>(filePath: string): Promise<Record<string, T>> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, T>;
    }
  } catch {
    // File does not exist yet or is unreadable
  }
  return {};
}

async function writeLocalJsonMap<T>(
  filePath: string,
  data: Record<string, T>,
): Promise<void> {
  await fs.mkdir(LOCAL_STORE_DIR, { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf8");
}

function validateStoredLines(rawLines: unknown): WorkloadLine[] | null {
  if (!Array.isArray(rawLines) || rawLines.length === 0) return null;
  const lines: WorkloadLine[] = [];
  for (const item of rawLines) {
    const checked = WorkloadLineSchema.safeParse(item);
    if (!checked.success) return null;
    lines.push({
      id: checked.data.id,
      name: checked.data.name,
      modelId: checked.data.modelId,
      monthlyInputTokens: checked.data.monthlyInputTokens,
      monthlyOutputTokens: checked.data.monthlyOutputTokens,
      cacheHitRate: checked.data.cacheHitRate,
      batchEligibleRate: checked.data.batchEligibleRate,
      ...(checked.data.cacheWriteRate !== undefined
        ? { cacheWriteRate: checked.data.cacheWriteRate }
        : {}),
      ...(checked.data.routingSplit !== undefined
        ? { routingSplit: checked.data.routingSplit }
        : {}),
    });
  }
  return lines;
}

const STATELESS_PREFIX = "s1_";
const MAX_STATELESS_ID_LENGTH = 4096;
const MAX_INFLATED_BYTES = 32_768;

/**
 * Encodes a validated workload snapshot into a URL-safe stateless share ID
 * (`s1_<deflate-base64url>`) so `/r/[id]` and `/r/[id]/opengraph-image` work
 * reliably across serverless instances without Supabase.
 */
export function encodeStatelessShare(
  lines: WorkloadLine[],
  title?: string,
): string {
  const payload = {
    t: title?.trim() || "Meterline Cost Breakdown",
    l: lines,
  };
  const compressed = zlib.deflateRawSync(
    Buffer.from(JSON.stringify(payload), "utf8"),
    { level: 9 },
  );
  return `${STATELESS_PREFIX}${compressed.toString("base64url")}`;
}

/**
 * Decodes and strictly validates a stateless share ID. Returns `null` for any
 * malformed, tampered, oversized, or schema-invalid ID.
 */
export function decodeStatelessShare(id: string): StoredShareSnapshot | null {
  const trimmed = id.trim();
  if (
    !trimmed.startsWith(STATELESS_PREFIX) ||
    trimmed.length <= STATELESS_PREFIX.length ||
    trimmed.length > MAX_STATELESS_ID_LENGTH
  ) {
    return null;
  }

  const encoded = trimmed.slice(STATELESS_PREFIX.length);
  if (!/^[A-Za-z0-9_-]+$/.test(encoded)) {
    return null;
  }

  try {
    const compressed = Buffer.from(encoded, "base64url");
    const inflated = zlib.inflateRawSync(compressed, {
      maxOutputLength: MAX_INFLATED_BYTES,
    });
    const parsed: unknown = JSON.parse(inflated.toString("utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }

    const raw = parsed as { t?: unknown; l?: unknown };
    const validated = ShareSnapshotSchema.safeParse({
      title: typeof raw.t === "string" ? raw.t : undefined,
      lines: raw.l,
    });
    if (!validated.success) {
      return null;
    }

    const validLines = validateStoredLines(validated.data.lines);
    if (!validLines) {
      return null;
    }

    return {
      id: trimmed,
      title: validated.data.title?.trim() || "Meterline Cost Breakdown",
      lines: validLines,
      createdAt: new Date(0).toISOString(),
    };
  } catch {
    return null;
  }
}

export async function saveShareSnapshot(
  lines: WorkloadLine[],
  title?: string,
): Promise<{
  snapshot: StoredShareSnapshot;
  storage: "supabase" | "stateless";
}> {
  const resolvedTitle = title?.trim() || "Meterline Cost Breakdown";
  const supabase = getSupabaseConfig();
  if (supabase) {
    const id = generateShortId();
    const snapshot: StoredShareSnapshot = {
      id,
      title: resolvedTitle,
      lines,
      createdAt: new Date().toISOString(),
    };
    try {
      const response = await fetch(`${supabase.url}/rest/v1/meterline_shares`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabase.serviceRoleKey,
          Authorization: `Bearer ${supabase.serviceRoleKey}`,
          Prefer: "return=minimal",
        },
        body: JSON.stringify({
          id: snapshot.id,
          title: snapshot.title,
          lines: snapshot.lines,
          created_at: snapshot.createdAt,
        }),
      });
      if (response.ok) {
        return { snapshot, storage: "supabase" };
      }
      console.warn(
        `[meterline:shares] Supabase insert failed (${response.status}); using stateless share URL.`,
      );
    } catch (error) {
      console.warn(
        "[meterline:shares] Supabase request failed; using stateless share URL.",
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  const statelessId = encodeStatelessShare(lines, resolvedTitle);
  const snapshot: StoredShareSnapshot = {
    id: statelessId,
    title: resolvedTitle,
    lines,
    createdAt: new Date().toISOString(),
  };
  return { snapshot, storage: "stateless" };
}

export async function getShareSnapshot(
  id: string,
): Promise<StoredShareSnapshot | null> {
  const rawId = id.trim();
  if (rawId.startsWith(STATELESS_PREFIX)) {
    return decodeStatelessShare(rawId);
  }

  const cleanId = rawId.toLowerCase();
  if (!/^[a-z0-9_-]{4,32}$/.test(cleanId)) {
    return null;
  }

  const supabase = getSupabaseConfig();
  if (supabase) {
    try {
      const response = await fetch(
        `${supabase.url}/rest/v1/meterline_shares?id=eq.${encodeURIComponent(
          cleanId,
        )}&select=id,title,lines,created_at&limit=1`,
        {
          headers: {
            apikey: supabase.serviceRoleKey,
            Authorization: `Bearer ${supabase.serviceRoleKey}`,
          },
          cache: "no-store",
        },
      );
      if (response.ok) {
        const rows = (await response.json()) as Array<{
          id?: string;
          title?: string;
          lines?: unknown;
          created_at?: string;
        }>;
        const row = rows[0];
        if (row?.id) {
          const validLines = validateStoredLines(row.lines);
          if (validLines) {
            return {
              id: row.id,
              title: row.title || "Meterline Cost Breakdown",
              lines: validLines,
              createdAt: row.created_at || new Date().toISOString(),
            };
          }
        }
      }
    } catch (error) {
      console.warn(
        "[meterline:shares] Supabase lookup failed; checking local fallback.",
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  const all = await readLocalJsonMap<StoredShareSnapshot>(LOCAL_SHARES_FILE);
  const local = all[cleanId];
  if (!local) return null;
  const validLines = validateStoredLines(local.lines);
  if (!validLines) return null;
  return {
    ...local,
    lines: validLines,
  };
}

export async function saveLeadRecord(
  record: Omit<StoredLeadRecord, "id" | "createdAt">,
): Promise<{ lead: StoredLeadRecord; storage: "supabase" | "local" }> {
  const lead: StoredLeadRecord = {
    ...record,
    id: `lead_${generateShortId()}`,
    createdAt: new Date().toISOString(),
  };

  const supabase = getSupabaseConfig();
  if (supabase) {
    try {
      const response = await fetch(`${supabase.url}/rest/v1/meterline_leads`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabase.serviceRoleKey,
          Authorization: `Bearer ${supabase.serviceRoleKey}`,
          Prefer: "return=minimal",
        },
        body: JSON.stringify({
          id: lead.id,
          email: lead.email,
          company: lead.company ?? null,
          share_id: lead.shareId ?? null,
          lines: lead.lines,
          baseline_monthly_cost: lead.baselineMonthlyCost,
          optimized_monthly_cost: lead.optimizedMonthlyCost,
          monthly_savings: lead.monthlySavings,
          created_at: lead.createdAt,
        }),
      });
      if (response.ok) {
        return { lead, storage: "supabase" };
      }
      console.warn(
        `[meterline:leads] Supabase insert failed (${response.status}); falling back to local store.`,
      );
    } catch (error) {
      console.warn(
        "[meterline:leads] Supabase request failed; falling back to local store.",
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  const all = await readLocalJsonMap<StoredLeadRecord>(LOCAL_LEADS_FILE);
  all[lead.id] = lead;
  await writeLocalJsonMap(LOCAL_LEADS_FILE, all);
  console.info(
    `[meterline:leads] Saved lead ${lead.id} locally (Supabase env vars not set).`,
  );
  return { lead, storage: "local" };
}

export async function sendLeadBreakdownEmail(
  email: string,
  analysis: CostAnalysisResult,
  shareUrl?: string,
): Promise<{ sent: boolean; provider: "resend" | "log_fallback" }> {
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail =
    process.env.RESEND_FROM_EMAIL?.trim() ||
    "Meterline <onboarding@resend.dev>";

  const topDowngrade = [...analysis.downgradeSuggestions].sort(
    (a, b) => b.monthlySavings - a.monthlySavings,
  )[0];

  const subject = `Your Meterline LLM Cost Breakdown — Save $${analysis.totalMonthlySavings.toFixed(
    2,
  )}/mo`;

  const textSummary = [
    "Meterline Deterministic LLM Cost Breakdown",
    "------------------------------------------",
    `Baseline Monthly Spend: $${analysis.totalBaselineMonthlyCost.toFixed(2)}/mo ($${analysis.totalBaselineAnnualCost.toFixed(2)}/yr)`,
    `Optimized Monthly Spend: $${analysis.totalOptimizedMonthlyCost.toFixed(2)}/mo ($${analysis.totalOptimizedAnnualCost.toFixed(2)}/yr)`,
    `Active Monthly Savings: $${analysis.totalMonthlySavings.toFixed(2)}/mo (${analysis.totalSavingsPct.toFixed(1)}%)`,
    `  - Caching: $${analysis.savingsBreakdown.caching.toFixed(2)}/mo`,
    `  - Batching: $${analysis.savingsBreakdown.batching.toFixed(2)}/mo`,
    `  - Routing: $${analysis.savingsBreakdown.routing.toFixed(2)}/mo`,
    topDowngrade
      ? `Top Tier Downgrade Opportunity: ${topDowngrade.currentModelName} -> ${topDowngrade.suggestedModelName} (save an extra $${topDowngrade.monthlySavings.toFixed(2)}/mo)`
      : "Tier Downgrade Opportunity: All workloads are already on small-tier models.",
    shareUrl ? `View interactive report: ${shareUrl}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  if (!resendKey) {
    console.info(
      `[meterline:email] RESEND_API_KEY not configured — logged email preview for ${email}:\n${textSummary}`,
    );
    return { sent: false, provider: "log_fallback" };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${resendKey}`,
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [email],
        subject,
        text: textSummary,
      }),
    });

    if (!response.ok) {
      console.warn(
        `[meterline:email] Resend returned HTTP ${response.status}; falling back to logged delivery.`,
      );
      return { sent: false, provider: "log_fallback" };
    }

    return { sent: true, provider: "resend" };
  } catch (error) {
    console.warn(
      "[meterline:email] Resend request error; falling back to logged delivery.",
      error instanceof Error ? error.message : String(error),
    );
    return { sent: false, provider: "log_fallback" };
  }
}

