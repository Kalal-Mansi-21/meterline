"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  ArrowDownRight,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Layers,
  Loader2,
  Mail,
  Share2,
  Sparkles,
  TrendingDown,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  analyzeWorkloadCosts,
  type WorkloadLine,
} from "@/lib/cost-engine";
import {
  MODELS,
  PROVIDER_LABELS,
  type ModelTier,
  type ProviderId,
} from "@/lib/models";
import { PROVIDER_IDS } from "@/lib/schema";
import {
  formatCompactTokens,
  formatUsd,
  getServerWorkloadsSnapshot,
  getWorkloadsSnapshot,
  subscribeWorkloads,
  writeWorkloads,
} from "@/lib/workload-store";

interface ResultsDashboardProps {
  initialLines?: WorkloadLine[];
  shareId?: string;
  shareTitle?: string;
  readOnly?: boolean;
}

const TIERS: readonly ModelTier[] = ["flagship", "mid", "small"];

const TIER_LABELS: Record<ModelTier, string> = {
  flagship: "Flagship",
  mid: "Mid-Tier",
  small: "Small",
};

function shortLabel(name: string, maxLen = 20): string {
  return name.length > maxLen ? `${name.slice(0, maxLen - 1)}…` : name;
}

export function ResultsDashboard({
  initialLines,
  shareId,
  shareTitle,
  readOnly = false,
}: ResultsDashboardProps) {
  const router = useRouter();
  const storedLines = useSyncExternalStore(
    subscribeWorkloads,
    getWorkloadsSnapshot,
    getServerWorkloadsSnapshot,
  );

  const lines = initialLines ?? storedLines;
  const analysis = useMemo(() => analyzeWorkloadCosts(lines), [lines]);

  // Share Link State
  const [activeSharePath, setActiveSharePath] = useState<string | null>(
    shareId ? `/r/${shareId}` : null,
  );
  const [activeShareId, setActiveShareId] = useState<string | undefined>(
    shareId,
  );
  const [isSharing, setIsSharing] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);

  // Lead Capture State
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [isSubmittingLead, setIsSubmittingLead] = useState(false);
  const [leadStatus, setLeadStatus] = useState<
    | { kind: "idle" }
    | { kind: "success"; message: string }
    | { kind: "error"; message: string }
  >({ kind: "idle" });

  // Combined potential savings (active optimizations + all same-provider downgrades)
  const combinedMonthlySavings =
    analysis.totalMonthlySavings + analysis.savingsBreakdown.downgrade;
  const combinedSavingsPct =
    analysis.totalBaselineMonthlyCost > 0
      ? (combinedMonthlySavings / analysis.totalBaselineMonthlyCost) * 100
      : 0;

  // Top optimization lever across caching, batching, routing, downgrade
  const topLever = useMemo(() => {
    const levers = [
      {
        label: "Prompt Caching",
        amount: analysis.savingsBreakdown.caching,
        detail: "Active cached-read discount",
      },
      {
        label: "Async Batch API",
        amount: analysis.savingsBreakdown.batching,
        detail: "Active batch-eligible discount",
      },
      {
        label: "Multi-Tier Routing",
        amount: analysis.savingsBreakdown.routing,
        detail: "Traffic split across tiers",
      },
      {
        label: "Tier Downgrade",
        amount: analysis.savingsBreakdown.downgrade,
        detail: "Same-provider one-tier step down",
      },
    ];
    levers.sort((a, b) => b.amount - a.amount);
    return levers[0];
  }, [analysis.savingsBreakdown]);

  // Chart 1 data: Baseline vs Optimized per workload line
  const lineComparisonData = useMemo(
    () =>
      analysis.lines.map((line) => ({
        name: shortLabel(line.name),
        fullName: line.name,
        Baseline: Number(line.baselineMonthlyCost.toFixed(2)),
        Optimized: Number(line.optimizedMonthlyCost.toFixed(2)),
      })),
    [analysis.lines],
  );

  // Chart 2 data: Savings by lever
  const leverBreakdownData = useMemo(
    () => [
      {
        lever: "Prompt Caching",
        savings: Number(analysis.savingsBreakdown.caching.toFixed(2)),
        color: "#09090b",
      },
      {
        lever: "Batch API",
        savings: Number(analysis.savingsBreakdown.batching.toFixed(2)),
        color: "#3f3f46",
      },
      {
        lever: "Model Routing",
        savings: Number(analysis.savingsBreakdown.routing.toFixed(2)),
        color: "#71717a",
      },
      {
        lever: "Tier Downgrade",
        savings: Number(analysis.savingsBreakdown.downgrade.toFixed(2)),
        color: "#10b981",
      },
    ],
    [analysis.savingsBreakdown],
  );

  // Side-by-side 6-provider × 3-tier comparison matrix
  const providerMatrix = useMemo(() => {
    const rows = PROVIDER_IDS.map((providerId: ProviderId) => {
      const tierCells = {} as Record<
        ModelTier,
        { modelId: string; modelName: string; monthlyCost: number } | null
      >;

      for (const tier of TIERS) {
        const model = MODELS.find(
          (candidate) =>
            candidate.provider === providerId && candidate.tier === tier,
        );
        if (!model) {
          tierCells[tier] = null;
          continue;
        }
        const simulatedLines: WorkloadLine[] = lines.map((line) => ({
          ...line,
          modelId: model.id,
          routingSplit: undefined,
        }));
        const simulated = analyzeWorkloadCosts(simulatedLines);
        tierCells[tier] = {
          modelId: model.id,
          modelName: model.name,
          monthlyCost: simulated.totalOptimizedMonthlyCost,
        };
      }

      return {
        providerId,
        providerLabel: PROVIDER_LABELS[providerId],
        tiers: tierCells,
      };
    });

    const lowestByTier = {} as Record<ModelTier, number>;
    for (const tier of TIERS) {
      const costs = rows
        .map((row) => row.tiers[tier]?.monthlyCost)
        .filter((cost): cost is number => typeof cost === "number");
      lowestByTier[tier] = costs.length > 0 ? Math.min(...costs) : 0;
    }

    return { rows, lowestByTier };
  }, [lines]);

  const handleCopyShareLink = async () => {
    if (lines.length === 0) return;
    setShareError(null);

    try {
      let path = activeSharePath;
      if (!path) {
        setIsSharing(true);
        const response = await fetch("/api/shares", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lines,
            title:
              lines.length === 1
                ? `${lines[0].name} — Cost Breakdown`
                : `Meterline Cost Breakdown (${lines.length} Workloads)`,
          }),
        });
        const data = (await response.json()) as {
          ok?: boolean;
          id?: string;
          path?: string;
          error?: string;
        };
        if (!response.ok || !data.ok || !data.path) {
          setShareError(data.error ?? "Unable to create share link right now.");
          return;
        }
        path = data.path;
        setActiveSharePath(path);
        setActiveShareId(data.id);
      }

      const fullUrl = `${window.location.origin}${path}`;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullUrl);
      }
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2500);
    } catch {
      setShareError("Could not create or copy share link. Please try again.");
    } finally {
      setIsSharing(false);
    }
  };

  const handleCloneToCalculator = () => {
    writeWorkloads(lines);
    router.push("/");
  };

  const handleLeadSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (lines.length === 0) return;

    setIsSubmittingLead(true);
    setLeadStatus({ kind: "idle" });

    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          ...(company.trim() ? { company: company.trim() } : {}),
          lines,
          ...(activeShareId ? { shareId: activeShareId } : {}),
        }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (!response.ok || !data.ok) {
        setLeadStatus({
          kind: "error",
          message:
            data.error ?? "Could not submit your email right now. Please retry.",
        });
        return;
      }

      setLeadStatus({
        kind: "success",
        message:
          data.message ??
          "Your cost breakdown and monthly pricing alert subscription are saved.",
      });
      setEmail("");
      setCompany("");
    } catch {
      setLeadStatus({
        kind: "error",
        message: "Network error while sending your report. Please try again.",
      });
    } finally {
      setIsSubmittingLead(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-950">
      {/* Header */}
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white shadow-xs transition-colors hover:bg-zinc-800"
              aria-label="Meterline Home"
            >
              <Layers className="h-4 w-4" />
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-semibold tracking-tight text-zinc-950">
                  {shareTitle || "Meterline Results Dashboard"}
                </h1>
                <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-medium text-zinc-600">
                  {readOnly
                    ? shareId && !shareId.startsWith("s1_")
                      ? `Shared Snapshot · ${shareId}`
                      : "Shared Snapshot"
                    : "Live Analysis"}
                </span>
              </div>
              <p className="text-xs text-zinc-500">
                100% deterministic cost math across {lines.length}{" "}
                {lines.length === 1 ? "workload" : "workloads"} and 6 providers
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {readOnly ? (
              <button
                type="button"
                onClick={handleCloneToCalculator}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-950"
              >
                <Copy className="h-3.5 w-3.5" />
                Edit in Calculator
              </button>
            ) : (
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-950"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Calculator
              </Link>
            )}

            <button
              type="button"
              onClick={handleCopyShareLink}
              disabled={isSharing || lines.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white shadow-xs transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSharing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Creating link…
                </>
              ) : shareCopied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  Share Link Copied
                </>
              ) : (
                <>
                  <Share2 className="h-3.5 w-3.5" />
                  Copy Share Link
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
        {shareError && (
          <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>{shareError}</span>
          </div>
        )}

        {activeSharePath && !readOnly && (
          <div className="flex flex-col gap-3 rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-3 text-xs text-emerald-900 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 sm:mt-0" />
              <div className="min-w-0">
                <p className="font-semibold text-emerald-950">
                  Shareable snapshot ready
                </p>
                <p className="text-[11px] text-emerald-700">
                  Includes dynamic Open Graph social preview card
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-emerald-900 transition-colors hover:bg-emerald-50"
              >
                {shareCopied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-emerald-700" />
                    Copy Link
                  </>
                )}
              </button>
              <a
                href={activeSharePath}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-100/70 px-2.5 py-1.5 text-[11px] font-medium text-emerald-900 transition-colors hover:bg-emerald-100"
              >
                Open
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>
        )}

        {lines.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-12 text-center">
            <p className="text-sm font-semibold text-zinc-900">
              No active workloads to analyze
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Add at least one workload line in the calculator to view charts,
              provider comparisons, and shareable reports.
            </p>
            <Link
              href="/"
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Go to Calculator
            </Link>
          </div>
        ) : (
          <>
            {/* 1. KPI Summary Cards */}
            <section aria-label="KPI Summary">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                  <p className="text-xs font-medium text-zinc-500">
                    Current Baseline Spend
                  </p>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-2xl font-semibold tracking-tight text-zinc-950 tabular-nums">
                      {formatUsd(analysis.totalBaselineMonthlyCost)}
                    </span>
                    <span className="text-xs text-zinc-400">/mo</span>
                  </div>
                  <p className="mt-2 text-xs text-zinc-500 tabular-nums">
                    {formatUsd(analysis.totalBaselineAnnualCost)}/yr unoptimized
                  </p>
                </div>

                <div className="rounded-xl border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                  <p className="text-xs font-medium text-zinc-500">
                    Optimized Spend
                  </p>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-2xl font-semibold tracking-tight text-zinc-950 tabular-nums">
                      {formatUsd(analysis.totalOptimizedMonthlyCost)}
                    </span>
                    <span className="text-xs text-zinc-400">/mo</span>
                  </div>
                  <p className="mt-2 text-xs text-zinc-500 tabular-nums">
                    {formatUsd(analysis.totalOptimizedAnnualCost)}/yr ·{" "}
                    <span className="font-medium text-emerald-700">
                      {formatUsd(analysis.totalProjectedMonthlyWithDowngrades)}
                      /mo
                    </span>{" "}
                    with downgrades
                  </p>
                </div>

                <div className="rounded-xl border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-zinc-500">
                      Total Estimated Savings
                    </p>
                    {combinedSavingsPct > 0 && (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 tabular-nums">
                        -{combinedSavingsPct.toFixed(1)}%
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-2xl font-semibold tracking-tight text-emerald-700 tabular-nums">
                      {formatUsd(combinedMonthlySavings)}
                    </span>
                    <span className="text-xs text-zinc-400">/mo</span>
                  </div>
                  <p className="mt-2 text-xs text-zinc-500 tabular-nums">
                    {formatUsd(combinedMonthlySavings * 12)}/yr total potential
                    ({formatUsd(analysis.totalMonthlySavings)}/mo active)
                  </p>
                </div>

                <div className="rounded-xl border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-zinc-500">
                      Top Optimization Lever
                    </p>
                    <TrendingDown className="h-3.5 w-3.5 text-emerald-600" />
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-lg font-semibold tracking-tight text-zinc-950">
                      {topLever.amount > 0 ? topLever.label : "Baseline Only"}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-zinc-500 tabular-nums">
                    {topLever.amount > 0 ? (
                      <>
                        <span className="font-medium text-emerald-700">
                          {formatUsd(topLever.amount)}/mo
                        </span>{" "}
                        · {topLever.detail}
                      </>
                    ) : (
                      "Enable caching, batching, or tier downgrades"
                    )}
                  </p>
                </div>
              </div>
            </section>

            {/* 2. Interactive Recharts Section */}
            <section
              aria-label="Cost and savings charts"
              className="grid grid-cols-1 gap-6 lg:grid-cols-2"
            >
              {/* Chart 1: Baseline vs Optimized per Workload */}
              <div className="rounded-xl border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                <div className="mb-4">
                  <h2 className="text-sm font-semibold text-zinc-950">
                    Baseline vs. Optimized Spend by Workload
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Monthly USD spend before and after active caching, batching,
                    and routing
                  </p>
                </div>

                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={lineComparisonData}
                      margin={{ top: 8, right: 12, left: 4, bottom: 8 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="#e4e4e7"
                      />
                      <XAxis
                        dataKey="name"
                        tick={{ fontSize: 11, fill: "#71717a" }}
                        axisLine={{ stroke: "#e4e4e7" }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: "#71717a" }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(value: number) => `$${value}`}
                      />
                      <Tooltip
                        formatter={(value) => [
                          formatUsd(Number(value ?? 0)),
                          undefined,
                        ]}
                        contentStyle={{
                          backgroundColor: "#ffffff",
                          border: "1px solid #e4e4e7",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: "12px" }} />
                      <Bar
                        dataKey="Baseline"
                        fill="#a1a1aa"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={44}
                      />
                      <Bar
                        dataKey="Optimized"
                        fill="#09090b"
                        radius={[4, 4, 0, 0]}
                        maxBarSize={44}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Chart 2: Savings Breakdown by Lever */}
              <div className="rounded-xl border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                <div className="mb-4">
                  <h2 className="text-sm font-semibold text-zinc-950">
                    Monthly Savings by Optimization Lever
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Non-overlapping waterfall attribution (zero double-counting)
                  </p>
                </div>

                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={leverBreakdownData}
                      layout="vertical"
                      margin={{ top: 8, right: 20, left: 20, bottom: 8 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        horizontal={false}
                        stroke="#e4e4e7"
                      />
                      <XAxis
                        type="number"
                        tick={{ fontSize: 11, fill: "#71717a" }}
                        axisLine={{ stroke: "#e4e4e7" }}
                        tickLine={false}
                        tickFormatter={(value: number) => `$${value}`}
                      />
                      <YAxis
                        type="category"
                        dataKey="lever"
                        width={105}
                        tick={{ fontSize: 11, fill: "#3f3f46" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        formatter={(value) => [
                          `${formatUsd(Number(value ?? 0))}/mo`,
                          "Monthly Savings",
                        ]}
                        contentStyle={{
                          backgroundColor: "#ffffff",
                          border: "1px solid #e4e4e7",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                      <Bar
                        dataKey="savings"
                        radius={[0, 4, 4, 0]}
                        maxBarSize={32}
                      >
                        {leverBreakdownData.map((entry) => (
                          <Cell key={entry.lever} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </section>

            {/* 3. Line-by-Line Breakdown Table */}
            <section
              aria-label="Line-by-line cost breakdown"
              className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
            >
              <div className="border-b border-zinc-100 px-5 py-4">
                <h2 className="text-sm font-semibold text-zinc-950">
                  Line-by-Line Cost Breakdown
                </h2>
                <p className="text-xs text-zinc-500">
                  Per-workload token volumes, active savings, and same-provider
                  tier downgrade opportunities
                </p>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-100 bg-zinc-50/70 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    <tr>
                      <th className="px-5 py-3">Workload</th>
                      <th className="px-4 py-3">Current Model</th>
                      <th className="px-4 py-3">Recommended Downgrade</th>
                      <th className="px-4 py-3 text-right">Monthly Tokens</th>
                      <th className="px-4 py-3 text-right">Baseline</th>
                      <th className="px-4 py-3 text-right">Optimized</th>
                      <th className="px-5 py-3 text-right">Net Savings</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {analysis.lines.map((line) => (
                      <tr key={line.id} className="hover:bg-zinc-50/60">
                        <td className="px-5 py-3.5 font-medium text-zinc-950">
                          {line.name}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="font-medium text-zinc-800">
                            {line.modelName}
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            {PROVIDER_LABELS[line.provider]} ·{" "}
                            {TIER_LABELS[line.tier]}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          {line.downgradeSuggestion ? (
                            <div className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/70 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
                              <ArrowDownRight className="h-3 w-3" />
                              {line.downgradeSuggestion.suggestedModelName} (
                              -{formatUsd(line.downgradeSuggestion.monthlySavings)}
                              /mo)
                            </div>
                          ) : (
                            <span className="text-zinc-400">
                              Already optimal tier
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-zinc-600 tabular-nums">
                          <div>
                            {formatCompactTokens(
                              line.inputPartition.totalInputTokens,
                            ).replace(" tokens", "")}{" "}
                            in
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            {formatCompactTokens(
                              line.monthlyOutputTokens,
                            ).replace(" tokens", "")}{" "}
                            out
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-zinc-600 tabular-nums">
                          {formatUsd(line.baselineMonthlyCost)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-semibold text-zinc-950 tabular-nums">
                          {formatUsd(line.optimizedMonthlyCost)}
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono tabular-nums">
                          <span className="font-medium text-emerald-700">
                            {formatUsd(line.monthlySavings)}
                          </span>
                          {line.savingsPct > 0 && (
                            <div className="text-[11px] text-emerald-600">
                              -{line.savingsPct.toFixed(1)}%
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="border-t border-zinc-200 bg-zinc-50/80 font-medium text-zinc-950">
                    <tr>
                      <td colSpan={4} className="px-5 py-3 text-xs">
                        Total Monthly Spend ({analysis.lines.length}{" "}
                        {analysis.lines.length === 1 ? "line" : "lines"})
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatUsd(analysis.totalBaselineMonthlyCost)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatUsd(analysis.totalOptimizedMonthlyCost)}
                      </td>
                      <td className="px-5 py-3 text-right font-mono text-emerald-700 tabular-nums">
                        {formatUsd(analysis.totalMonthlySavings)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </section>

            {/* 4. Side-by-Side 6-Provider Model Comparison */}
            <section
              aria-label="Side-by-side 6-provider comparison"
              className="overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
            >
              <div className="border-b border-zinc-100 px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-zinc-950">
                      Side-by-Side 6-Provider Comparison
                    </h2>
                    <p className="text-xs text-zinc-500">
                      Your exact token volume &amp; active cache/batch rates
                      simulated across all 18 catalog models (flagship, mid,
                      small)
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                    <Sparkles className="h-3 w-3" />
                    Lowest cost per tier highlighted
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-100 bg-zinc-50/70 text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                    <tr>
                      <th className="px-5 py-3">Provider</th>
                      <th className="px-4 py-3">Flagship Tier</th>
                      <th className="px-4 py-3">Mid Tier</th>
                      <th className="px-5 py-3">Small Tier</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {providerMatrix.rows.map((row) => (
                      <tr key={row.providerId} className="hover:bg-zinc-50/50">
                        <td className="px-5 py-3.5 font-semibold text-zinc-900">
                          {row.providerLabel}
                        </td>
                        {TIERS.map((tier) => {
                          const cell = row.tiers[tier];
                          if (!cell) {
                            return (
                              <td
                                key={tier}
                                className="px-4 py-3.5 text-zinc-400"
                              >
                                —
                              </td>
                            );
                          }
                          const isLowest =
                            Math.abs(
                              cell.monthlyCost -
                                providerMatrix.lowestByTier[tier],
                            ) < 0.005;
                          const delta =
                            cell.monthlyCost -
                            analysis.totalOptimizedMonthlyCost;
                          return (
                            <td key={tier} className="px-4 py-3.5">
                              <div
                                className={`rounded-lg border px-3 py-2 ${
                                  isLowest
                                    ? "border-emerald-200 bg-emerald-50/60"
                                    : "border-zinc-100 bg-zinc-50/40"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-medium text-zinc-800">
                                    {cell.modelName}
                                  </span>
                                  {isLowest && (
                                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                                      Lowest
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1 flex items-baseline justify-between font-mono tabular-nums">
                                  <span className="text-sm font-semibold text-zinc-950">
                                    {formatUsd(cell.monthlyCost)}
                                    <span className="text-[10px] font-normal text-zinc-400">
                                      /mo
                                    </span>
                                  </span>
                                  <span
                                    className={`text-[11px] ${
                                      delta < -0.01
                                        ? "text-emerald-700"
                                        : delta > 0.01
                                          ? "text-zinc-400"
                                          : "text-zinc-500"
                                    }`}
                                  >
                                    {delta < -0.01
                                      ? `-${formatUsd(Math.abs(delta))}`
                                      : delta > 0.01
                                        ? `+${formatUsd(delta)}`
                                        : "Current"}
                                  </span>
                                </div>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* 5. Lead Capture Card */}
            <section
              aria-label="Email cost breakdown and pricing alerts"
              className="rounded-xl border border-zinc-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
            >
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-6">
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700">
                    <Mail className="h-3 w-3" />
                    Monthly Pricing Alerts
                  </div>
                  <h2 className="mt-3 text-base font-semibold text-zinc-950">
                    Email me this cost breakdown &amp; monthly pricing alerts
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                    Get a clean summary of your{" "}
                    <span className="font-medium text-zinc-800">
                      {formatUsd(analysis.totalOptimizedMonthlyCost)}/mo
                    </span>{" "}
                    optimized plan and automatic notifications when OpenAI,
                    Anthropic, Google, Mistral, DeepSeek, or open-weight rates
                    drop.
                  </p>
                </div>

                <form
                  onSubmit={handleLeadSubmit}
                  className="space-y-3 lg:col-span-6"
                >
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="lead-email"
                        className="block text-xs font-medium text-zinc-600"
                      >
                        Work email
                      </label>
                      <input
                        id="lead-email"
                        type="email"
                        required
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="you@company.com"
                        className="mt-1 w-full rounded-lg border border-zinc-200 bg-zinc-50/50 px-3 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="lead-company"
                        className="block text-xs font-medium text-zinc-600"
                      >
                        Team / Company{" "}
                        <span className="text-zinc-400">(optional)</span>
                      </label>
                      <input
                        id="lead-company"
                        type="text"
                        value={company}
                        onChange={(event) => setCompany(event.target.value)}
                        placeholder="Acme AI"
                        className="mt-1 w-full rounded-lg border border-zinc-200 bg-zinc-50/50 px-3 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-[11px] text-zinc-400">
                      No spam. Unsubscribe anytime.
                    </p>
                    <button
                      type="submit"
                      disabled={isSubmittingLead}
                      className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {isSubmittingLead ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Sending…
                        </>
                      ) : (
                        <>
                          <Mail className="h-3.5 w-3.5" />
                          Send Breakdown
                        </>
                      )}
                    </button>
                  </div>

                  {leadStatus.kind === "success" && (
                    <div
                      role="status"
                      className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-xs text-emerald-900"
                    >
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                      <span>{leadStatus.message}</span>
                    </div>
                  )}

                  {leadStatus.kind === "error" && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-900"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <span>{leadStatus.message}</span>
                    </div>
                  )}
                </form>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

