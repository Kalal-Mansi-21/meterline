import type { WorkloadLine } from "@/lib/cost-engine";
import { WorkloadLineSchema } from "@/lib/schema";

export const WORKLOAD_STORAGE_KEY = "meterline:workloads:v1";

export const DEFAULT_WORKLOADS: WorkloadLine[] = [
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

const storeListeners = new Set<() => void>();
let cachedRawStorage: string | null | undefined = undefined;
let cachedParsedWorkloads: WorkloadLine[] = DEFAULT_WORKLOADS;

function emitStoreChange() {
  for (const listener of storeListeners) {
    listener();
  }
}

export function subscribeWorkloads(listener: () => void): () => void {
  storeListeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === WORKLOAD_STORAGE_KEY) {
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

export function getWorkloadsSnapshot(): WorkloadLine[] {
  if (typeof window === "undefined") {
    return DEFAULT_WORKLOADS;
  }
  try {
    const raw = window.localStorage.getItem(WORKLOAD_STORAGE_KEY);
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

export function getServerWorkloadsSnapshot(): WorkloadLine[] {
  return DEFAULT_WORKLOADS;
}

export function writeWorkloads(next: WorkloadLine[]) {
  cachedParsedWorkloads = next;
  if (typeof window !== "undefined") {
    try {
      const serialized = JSON.stringify(next);
      cachedRawStorage = serialized;
      window.localStorage.setItem(WORKLOAD_STORAGE_KEY, serialized);
    } catch {
      // Ignore storage quota errors while keeping in-memory state updated
    }
  }
  emitStoreChange();
}

export function formatUsd(amount: number): string {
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

export function formatCompactTokens(tokens: number): string {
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

