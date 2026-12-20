"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  ArrowDownRight,
  CheckCircle2,
  Copy,
  Layers,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  TrendingDown,
} from "lucide-react";
import {
  analyzeWorkloadCosts,
  type WorkloadLine,
} from "@/lib/cost-engine";
import {
  getModelById,
  getModelsByProvider,
  MODELS,
  PROVIDER_LABELS,
  type ModelTier,
  type ProviderId,
} from "@/lib/models";
import {
  PROVIDER_IDS,
  WorkloadLineSchema,
  type IntakeApiResult,
} from "@/lib/schema";

const STORAGE_KEY = "meterline:workloads:v1";

const DEFAULT_WORKLOADS: WorkloadLine[] = [
  {
    id: "support-bot",
    name: "Customer Support Bot",
    modelId: "openai-gpt-4.1",
    monthlyInputTokens: 50_000_000,
    monthlyOutputTokens: 10_000_000,
    cacheHitRate: 0.4,
    batchEligibleRate: 0,
  },
  {
    id: "nightly-summaries",
    name: "Nightly Document Summaries",
    modelId: "anthropic-claude-sonnet-4",
    monthlyInputTokens: 30_000_000,
    monthlyOutputTokens: 6_000_000,
    cacheHitRate: 0.25,
    batchEligibleRate: 0.8,
  },
];

const EXAMPLE_PROMPTS = [
  "Support bot on GPT-4o with 50M input tokens/month, 10M output, 40% cached",
  "RAG assistant on Claude Sonnet 4 using 80M input tokens and 12M output tokens per month, 65% cache hit rate, 20% batch",
  "Nightly document summarizer on Gemini 2.5 Pro with 120M input, 20M output, 85% batch-eligible, plus a Haiku classifier doing 40M input and 4M output",
] as const;

const TIER_LABELS: Record<ModelTier, string> = {
  flagship: "Flagship",
  mid: "Mid",
  small: "Small",
};

// Reactive localStorage store with referential caching for useSyncExternalStore
const storeListeners = new Set<() => void>();
let cachedRawStorage: string | null | undefined = undefined;
let cachedParsedWorkloads: WorkloadLine[] = DEFAULT_WORKLOADS;

function emitStoreChange() {
  for (const listener of storeListeners) {
    listener();
  }
}

function subscribeWorkloads(listener: () => void): () => void {
  storeListeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      cachedRawStorage = undefined;
      listener();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
  }
  return () => {
    storeListeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
    }
  };
}

function getWorkloadsSnapshot(): WorkloadLine[] {
  if (typeof window === "undefined") {
    return DEFAULT_WORKLOADS;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRawStorage) {
      return cachedParsedWorkloads;
    }
    cachedRawStorage = raw;
    if (!raw) {
      cachedParsedWorkloads = DEFAULT_WORKLOADS;
      return cachedParsedWorkloads;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      cachedParsedWorkloads = DEFAULT_WORKLOADS;
      return cachedParsedWorkloads;
    }
    const validLines: WorkloadLine[] = [];
    for (const item of parsed) {
      const checked = WorkloadLineSchema.safeParse(item);
      if (checked.success) {
        validLines.push({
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
    }
    cachedParsedWorkloads = validLines;
    return cachedParsedWorkloads;
  } catch {
    cachedParsedWorkloads = DEFAULT_WORKLOADS;
    return cachedParsedWorkloads;
  }
}

function getServerWorkloadsSnapshot(): WorkloadLine[] {
  return DEFAULT_WORKLOADS;
}

function writeWorkloads(next: WorkloadLine[]) {
  cachedParsedWorkloads = next;
  if (typeof window !== "undefined") {
    try {
      const serialized = JSON.stringify(next);
      cachedRawStorage = serialized;
      window.localStorage.setItem(STORAGE_KEY, serialized);
    } catch {
      // Ignore storage quota errors while keeping in-memory state updated
    }
  }
  emitStoreChange();
}

function createLineId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `wl-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `wl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function formatUsd(amount: number): string {
  if (!Number.isFinite(amount)) return "$0.00";
  if (amount >= 1000) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(amount);
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatCompactTokens(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return "0 tokens";
  if (tokens >= 1_000_000_000) {
    return `${(tokens / 1_000_000_000).toFixed(2).replace(/\.00$/, "")}B tokens`;
  }
  if (tokens >= 1_000_000) {
    return `${(tokens / 1_000_000).toFixed(1).replace(/\.0$/, "")}M tokens`;
  }
  if (tokens >= 1_000) {
    return `${(tokens / 1_000).toFixed(1).replace(/\.0$/, "")}K tokens`;
  }
  return `${Math.round(tokens)} tokens`;
}

export function WorkloadForm() {
  const lines = useSyncExternalStore(
    subscribeWorkloads,
    getWorkloadsSnapshot,
    getServerWorkloadsSnapshot,
  );

  const [prompt, setPrompt] = useState("");
  const [isParsing, setIsParsing] = useState(false);
  const [intakeBanner, setIntakeBanner] = useState<
    | { kind: "idle" }
    | { kind: "success"; message: string; assumptions: string[] }
    | { kind: "fallback"; message: string }
  >({ kind: "idle" });

  const analysis = useMemo(() => analyzeWorkloadCosts(lines), [lines]);

  const topDowngrade = useMemo(() => {
    if (analysis.downgradeSuggestions.length === 0) return null;
    return [...analysis.downgradeSuggestions].sort(
      (a, b) => b.monthlySavings - a.monthlySavings,
    )[0];
  }, [analysis.downgradeSuggestions]);

  const updateLines = (updater: (current: WorkloadLine[]) => WorkloadLine[]) => {
    writeWorkloads(updater(lines));
  };

  const handleAddRow = () => {
    const newRow: WorkloadLine = {
      id: createLineId(),
      name: `Workload ${lines.length + 1}`,
      modelId: "openai-gpt-4.1-mini",
      monthlyInputTokens: 10_000_000,
      monthlyOutputTokens: 2_000_000,
      cacheHitRate: 0,
      batchEligibleRate: 0,
    };
    updateLines((prev) => [...prev, newRow]);
  };

  const handleDuplicateRow = (line: WorkloadLine) => {
    const copy: WorkloadLine = {
      ...line,
      id: createLineId(),
      name: `${line.name} (Copy)`,
      ...(line.routingSplit
        ? { routingSplit: line.routingSplit.map((entry) => ({ ...entry })) }
        : {}),
    };
    updateLines((prev) => {
      const idx = prev.findIndex((item) => item.id === line.id);
      if (idx === -1) return [...prev, copy];
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
  };

  const handleRemoveRow = (id: string) => {
    updateLines((prev) => prev.filter((item) => item.id !== id));
  };

  const handleResetDefaults = () => {
    writeWorkloads(DEFAULT_WORKLOADS);
    setIntakeBanner({ kind: "idle" });
  };

  const handleUpdateField = <K extends keyof WorkloadLine>(
    id: string,
    field: K,
    value: WorkloadLine[K],
  ) => {
    updateLines((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item)),
    );
  };

  const handleProviderChange = (id: string, nextProvider: ProviderId) => {
    updateLines((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const currentModel = getModelById(item.modelId);
        const providerModels = getModelsByProvider(nextProvider);
        const sameTier = providerModels.find(
          (candidate) => candidate.tier === currentModel.tier,
        );
        const nextModel = sameTier ?? providerModels[0];
        return {
          ...item,
          modelId: nextModel.id,
          routingSplit: undefined,
        };
      }),
    );
  };

  const handleApplyDowngrade = (lineId: string, suggestedModelId: string) => {
    updateLines((prev) =>
      prev.map((item) =>
        item.id === lineId
          ? { ...item, modelId: suggestedModelId, routingSplit: undefined }
          : item,
      ),
    );
  };

  const handleParseWorkload = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = prompt.trim();
    if (!trimmed) {
      setIntakeBanner({
        kind: "fallback",
        message:
          "Enter a workload description above, pick an example chip, or edit the manual rows directly below.",
      });
      return;
    }

    setIsParsing(true);
    setIntakeBanner({ kind: "idle" });

    try {
      const response = await fetch("/api/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: trimmed }),
      });

      const data = (await response.json()) as IntakeApiResult;
      if (data.fallback) {
        setIntakeBanner({
          kind: "fallback",
          message: data.error,
        });
        return;
      }

      const normalizedLines: WorkloadLine[] = data.lines.map((line) => ({
        id: line.id || createLineId(),
        name: line.name,
        modelId: line.modelId,
        monthlyInputTokens: line.monthlyInputTokens,
        monthlyOutputTokens: line.monthlyOutputTokens,
        cacheHitRate: line.cacheHitRate,
        batchEligibleRate: line.batchEligibleRate,
        ...(line.cacheWriteRate !== undefined
          ? { cacheWriteRate: line.cacheWriteRate }
          : {}),
        ...(line.routingSplit !== undefined
          ? { routingSplit: line.routingSplit }
          : {}),
      }));

      writeWorkloads(normalizedLines);
      setIntakeBanner({
        kind: "success",
        message: `Parsed ${normalizedLines.length} workload ${
          normalizedLines.length === 1 ? "line" : "lines"
        } into the calculator below. Review or fine-tune any slider at any time.`,
        assumptions: data.assumptions ?? [],
      });
    } catch {
      setIntakeBanner({
        kind: "fallback",
        message:
          "Could not reach the intake endpoint. Use the manual workload form below—all cost math runs locally in real time.",
      });
    } finally {
      setIsParsing(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-950">
      {/* Top Bar */}
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white shadow-xs">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold tracking-tight text-zinc-950">
                  Meterline
                </h1>
                <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-medium text-zinc-600">
                  Deterministic Engine
                </span>
              </div>
              <p className="text-xs text-zinc-500">
                LLM API cost breakdown &amp; optimization across 6 providers (
                {MODELS.length} models)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-950"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset sample
          </button>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
        {/* Live Cost Preview Bar */}
        <section aria-label="Live cost preview">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* Monthly Spend */}
            <div className="rounded-xl border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <p className="text-xs font-medium text-zinc-500">
                Optimized Monthly Spend
              </p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-semibold tracking-tight text-zinc-950 tabular-nums">
                  {formatUsd(analysis.totalOptimizedMonthlyCost)}
                </span>
                <span className="text-xs text-zinc-400">/mo</span>
              </div>
              <div className="mt-2 flex items-center gap-2 text-xs">
                <span className="text-zinc-500 tabular-nums">
                  Baseline: {formatUsd(analysis.totalBaselineMonthlyCost)}
                </span>
                {analysis.totalSavingsPct > 0 && (
                  <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 tabular-nums">
                    -{analysis.totalSavingsPct.toFixed(1)}%
                  </span>
                )}
              </div>
            </div>

            {/* Annualized Spend */}
            <div className="rounded-xl border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <p className="text-xs font-medium text-zinc-500">
                Projected Annual Spend
              </p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-semibold tracking-tight text-zinc-950 tabular-nums">
                  {formatUsd(analysis.totalOptimizedAnnualCost)}
                </span>
                <span className="text-xs text-zinc-400">/yr</span>
              </div>
              <p className="mt-2 text-xs text-zinc-500 tabular-nums">
                {analysis.totalAnnualSavings > 0 ? (
                  <span className="font-medium text-emerald-700">
                    Saving {formatUsd(analysis.totalAnnualSavings)}/yr
                  </span>
                ) : (
                  "Adjust caching or batching to model savings"
                )}
              </p>
            </div>

            {/* Active Optimization Breakdown */}
            <div className="rounded-xl border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <p className="text-xs font-medium text-zinc-500">
                Active Monthly Savings
              </p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="text-2xl font-semibold tracking-tight text-emerald-700 tabular-nums">
                  {formatUsd(analysis.totalMonthlySavings)}
                </span>
                <span className="text-xs text-zinc-400">/mo</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-500 tabular-nums">
                <span>
                  Cache: {formatUsd(analysis.savingsBreakdown.caching)}
                </span>
                <span>
                  Batch: {formatUsd(analysis.savingsBreakdown.batching)}
                </span>
                {analysis.savingsBreakdown.routing > 0 && (
                  <span>
                    Route: {formatUsd(analysis.savingsBreakdown.routing)}
                  </span>
                )}
              </div>
            </div>

            {/* Top Downgrade / Optimization Lever */}
            <div className="rounded-xl border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <div className="flex items-center justify-between">
                <p className="text-xs font-medium text-zinc-500">
                  Top Downgrade Saving
                </p>
                <TrendingDown className="h-3.5 w-3.5 text-emerald-600" />
              </div>
              {topDowngrade ? (
                <>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="text-2xl font-semibold tracking-tight text-zinc-950 tabular-nums">
                      +{formatUsd(topDowngrade.monthlySavings)}
                    </span>
                    <span className="text-xs text-zinc-400">/mo extra</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-zinc-600">
                      {topDowngrade.currentModelName} →{" "}
                      <span className="font-medium text-zinc-900">
                        {topDowngrade.suggestedModelName}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleApplyDowngrade(
                          topDowngrade.lineId,
                          topDowngrade.suggestedModelId,
                        )
                      }
                      className="shrink-0 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-medium text-zinc-800 transition-colors hover:border-zinc-300 hover:bg-zinc-100"
                    >
                      Apply
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950 tabular-nums">
                    $0.00
                  </div>
                  <p className="mt-2 text-xs text-zinc-500">
                    All active workloads are already on small-tier models.
                  </p>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Plain-English AI Intake Box */}
        <section
          aria-label="Plain-English AI workload intake"
          className="rounded-xl border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] sm:p-6"
        >
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-zinc-700" />
              <h2 className="text-sm font-semibold text-zinc-950">
                Plain-English Workload Intake
              </h2>
            </div>
            <span className="text-xs text-zinc-500">
              AI only extracts structured token rows — all cost math is 100%
              deterministic
            </span>
          </div>

          <form onSubmit={handleParseWorkload} className="mt-4 space-y-3">
            <textarea
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              rows={3}
              placeholder="e.g. Support bot on GPT-4o with 50M input tokens/month, 10M output, 40% cached, plus a nightly Claude Sonnet summary job doing 20M input and 5M output at 80% batch"
              className="w-full resize-none rounded-lg border border-zinc-200 bg-zinc-50/50 px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 transition-colors focus:border-zinc-400 focus:bg-white focus:outline-none"
            />

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] font-medium text-zinc-400">
                  Examples:
                </span>
                {EXAMPLE_PROMPTS.map((example, idx) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => setPrompt(example)}
                    className="rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-left text-[11px] text-zinc-600 transition-colors hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-900"
                  >
                    {idx === 0
                      ? "Support bot on GPT-4o (50M in, 40% cached)"
                      : idx === 1
                        ? "Claude Sonnet RAG (80M in, 65% cached)"
                        : "Gemini Pro batch + Haiku classifier"}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={isParsing}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isParsing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Parsing...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    Parse Workload
                  </>
                )}
              </button>
            </div>
          </form>

          {intakeBanner.kind === "fallback" && (
            <div
              role="status"
              className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-200/80 bg-amber-50/70 px-3.5 py-3 text-xs text-amber-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div className="space-y-0.5">
                <p className="font-medium text-amber-950">
                  Manual mode ready below
                </p>
                <p className="text-amber-800">{intakeBanner.message}</p>
              </div>
            </div>
          )}

          {intakeBanner.kind === "success" && (
            <div
              role="status"
              className="mt-4 flex items-start gap-2.5 rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-3 text-xs text-emerald-900"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div className="space-y-1.5">
                <p className="font-medium text-emerald-950">
                  {intakeBanner.message}
                </p>
                {intakeBanner.assumptions.length > 0 && (
                  <ul className="list-disc space-y-0.5 pl-4 text-emerald-800">
                    {intakeBanner.assumptions.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Manual Workload Rows */}
        <section aria-label="Manual workload rows" className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-zinc-950">
                Workload Lines ({lines.length})
              </h2>
              <p className="text-xs text-zinc-500">
                Saved automatically in your browser. Adjust models, token
                volumes, caching, or batch eligibility below.
              </p>
            </div>

            <button
              type="button"
              onClick={handleAddRow}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-900 shadow-2xs transition-colors hover:border-zinc-300 hover:bg-zinc-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Workload
            </button>
          </div>

          {lines.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-10 text-center">
              <p className="text-sm font-medium text-zinc-900">
                No workloads configured yet
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Use the Plain-English intake above or add a manual workload row
                to model your LLM API costs.
              </p>
              <button
                type="button"
                onClick={handleAddRow}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Add First Workload
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {lines.map((line, index) => {
                const selectedModel = getModelById(line.modelId);
                const providerModels = getModelsByProvider(
                  selectedModel.provider,
                );
                const lineResult = analysis.lines[index];
                const cachePct = Math.round(line.cacheHitRate * 100);
                const batchPct = Math.round(line.batchEligibleRate * 100);

                return (
                  <div
                    key={line.id}
                    className="rounded-xl border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-shadow hover:shadow-[0_2px_8px_rgba(0,0,0,0.05)]"
                  >
                    {/* Card Header */}
                    <div className="flex flex-col gap-3 border-b border-zinc-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-1 items-center gap-2.5">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-zinc-100 font-mono text-xs font-medium text-zinc-600">
                          {index + 1}
                        </span>
                        <input
                          type="text"
                          value={line.name}
                          aria-label={`Workload ${index + 1} name`}
                          onChange={(event) =>
                            handleUpdateField(
                              line.id,
                              "name",
                              event.target.value,
                            )
                          }
                          placeholder="Workload name"
                          className="w-full max-w-sm rounded-md border border-transparent bg-transparent px-2 py-1 text-sm font-medium text-zinc-950 transition-colors hover:border-zinc-200 focus:border-zinc-300 focus:bg-zinc-50 focus:outline-none"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        <div className="text-right tabular-nums">
                          <span className="text-sm font-semibold text-zinc-950">
                            {formatUsd(lineResult.optimizedMonthlyCost)}
                            <span className="text-xs font-normal text-zinc-400">
                              /mo
                            </span>
                          </span>
                          {lineResult.monthlySavings > 0 && (
                            <span className="ml-2 text-xs text-zinc-400 line-through">
                              {formatUsd(lineResult.baselineMonthlyCost)}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1 border-l border-zinc-200 pl-3">
                          <button
                            type="button"
                            onClick={() => handleDuplicateRow(line)}
                            title="Duplicate workload"
                            aria-label={`Duplicate ${line.name}`}
                            className="rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(line.id)}
                            title="Remove workload"
                            aria-label={`Remove ${line.name}`}
                            className="rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Controls Grid */}
                    <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
                      {/* Provider */}
                      <div>
                        <label
                          htmlFor={`provider-${line.id}`}
                          className="block text-xs font-medium text-zinc-600"
                        >
                          Provider
                        </label>
                        <select
                          id={`provider-${line.id}`}
                          value={selectedModel.provider}
                          onChange={(event) =>
                            handleProviderChange(
                              line.id,
                              event.target.value as ProviderId,
                            )
                          }
                          className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-400 focus:outline-none"
                        >
                          {PROVIDER_IDS.map((providerId) => (
                            <option key={providerId} value={providerId}>
                              {PROVIDER_LABELS[providerId]}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Model */}
                      <div>
                        <label
                          htmlFor={`model-${line.id}`}
                          className="block text-xs font-medium text-zinc-600"
                        >
                          Model
                        </label>
                        <select
                          id={`model-${line.id}`}
                          value={line.modelId}
                          onChange={(event) =>
                            handleUpdateField(
                              line.id,
                              "modelId",
                              event.target.value,
                            )
                          }
                          className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-400 focus:outline-none"
                        >
                          {providerModels.map((model) => (
                            <option key={model.id} value={model.id}>
                              {model.name} ({TIER_LABELS[model.tier]})
                            </option>
                          ))}
                        </select>
                        <p className="mt-1 font-mono text-[11px] text-zinc-400">
                          ${selectedModel.inputPer1M}/1M in · $
                          {selectedModel.outputPer1M}/1M out
                        </p>
                      </div>

                      {/* Monthly Input Tokens */}
                      <div>
                        <label
                          htmlFor={`input-tokens-${line.id}`}
                          className="block text-xs font-medium text-zinc-600"
                        >
                          Monthly Input Tokens
                        </label>
                        <input
                          id={`input-tokens-${line.id}`}
                          type="number"
                          min={0}
                          step={1_000_000}
                          value={line.monthlyInputTokens}
                          onChange={(event) => {
                            const next = Number(event.target.value);
                            handleUpdateField(
                              line.id,
                              "monthlyInputTokens",
                              Number.isFinite(next) && next >= 0 ? next : 0,
                            );
                          }}
                          className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm text-zinc-900 tabular-nums focus:border-zinc-400 focus:outline-none"
                        />
                        <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
                          {formatCompactTokens(line.monthlyInputTokens)}
                        </p>
                      </div>

                      {/* Monthly Output Tokens */}
                      <div>
                        <label
                          htmlFor={`output-tokens-${line.id}`}
                          className="block text-xs font-medium text-zinc-600"
                        >
                          Monthly Output Tokens
                        </label>
                        <input
                          id={`output-tokens-${line.id}`}
                          type="number"
                          min={0}
                          step={500_000}
                          value={line.monthlyOutputTokens}
                          onChange={(event) => {
                            const next = Number(event.target.value);
                            handleUpdateField(
                              line.id,
                              "monthlyOutputTokens",
                              Number.isFinite(next) && next >= 0 ? next : 0,
                            );
                          }}
                          className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm text-zinc-900 tabular-nums focus:border-zinc-400 focus:outline-none"
                        />
                        <p className="mt-1 text-[11px] text-zinc-400 tabular-nums">
                          {formatCompactTokens(line.monthlyOutputTokens)}
                        </p>
                      </div>
                    </div>

                    {/* Optimization Sliders */}
                    <div className="mt-4 grid grid-cols-1 gap-4 border-t border-zinc-100 pt-4 md:grid-cols-2">
                      {/* Cache Hit Rate */}
                      <div>
                        <div className="flex items-center justify-between text-xs">
                          <label
                            htmlFor={`cache-${line.id}`}
                            className="font-medium text-zinc-600"
                          >
                            Prompt Cache Hit Rate
                          </label>
                          <span className="font-mono font-medium text-zinc-900 tabular-nums">
                            {cachePct}%
                          </span>
                        </div>
                        <input
                          id={`cache-${line.id}`}
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          value={cachePct}
                          onChange={(event) =>
                            handleUpdateField(
                              line.id,
                              "cacheHitRate",
                              Number(event.target.value) / 100,
                            )
                          }
                          className="mt-2 h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-zinc-200 accent-zinc-900"
                        />
                        <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-400 tabular-nums">
                          <span>
                            Cached read: ${selectedModel.cachedReadPer1M}/1M
                          </span>
                          {lineResult.savingsBreakdown.caching > 0 && (
                            <span className="font-medium text-emerald-700">
                              -{formatUsd(lineResult.savingsBreakdown.caching)}
                              /mo
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Batch Eligible Rate */}
                      <div>
                        <div className="flex items-center justify-between text-xs">
                          <label
                            htmlFor={`batch-${line.id}`}
                            className="font-medium text-zinc-600"
                          >
                            Batch-Eligible Share
                          </label>
                          <span className="font-mono font-medium text-zinc-900 tabular-nums">
                            {batchPct}%
                          </span>
                        </div>
                        <input
                          id={`batch-${line.id}`}
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          value={batchPct}
                          onChange={(event) =>
                            handleUpdateField(
                              line.id,
                              "batchEligibleRate",
                              Number(event.target.value) / 100,
                            )
                          }
                          className="mt-2 h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-zinc-200 accent-zinc-900"
                        />
                        <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-400 tabular-nums">
                          <span>
                            {selectedModel.batchDiscountPct > 0
                              ? `Batch API discount: ${selectedModel.batchDiscountPct}% off eligible`
                              : "No async batch discount for this model (0%)"}
                          </span>
                          {lineResult.savingsBreakdown.batching > 0 && (
                            <span className="font-medium text-emerald-700">
                              -{formatUsd(lineResult.savingsBreakdown.batching)}
                              /mo
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Routing Split Notice (if populated by AI intake) & Downgrade Pill */}
                    {(line.routingSplit || lineResult.downgradeSuggestion) && (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-3 text-xs">
                        {line.routingSplit ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-zinc-600">
                              Routing split:
                            </span>
                            {line.routingSplit.map((entry) => {
                              const splitModel = getModelById(entry.modelId);
                              return (
                                <span
                                  key={`${line.id}-${entry.modelId}`}
                                  className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[11px] text-zinc-700"
                                >
                                  {Math.round(entry.share * 100)}%{" "}
                                  {splitModel.name}
                                </span>
                              );
                            })}
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateField(
                                  line.id,
                                  "routingSplit",
                                  undefined,
                                )
                              }
                              className="ml-1 text-[11px] text-zinc-500 underline hover:text-zinc-900"
                            >
                              Clear split
                            </button>
                          </div>
                        ) : (
                          <span />
                        )}

                        {lineResult.downgradeSuggestion && (
                          <button
                            type="button"
                            onClick={() =>
                              handleApplyDowngrade(
                                line.id,
                                lineResult.downgradeSuggestion!
                                  .suggestedModelId,
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/70 px-2.5 py-1 text-[11px] font-medium text-emerald-800 transition-colors hover:bg-emerald-100/80"
                          >
                            <ArrowDownRight className="h-3.5 w-3.5" />
                            Downgrade to{" "}
                            {lineResult.downgradeSuggestion.suggestedModelName}{" "}
                            to save{" "}
                            {formatUsd(
                              lineResult.downgradeSuggestion.monthlySavings,
                            )}
                            /mo
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
