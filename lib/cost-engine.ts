import {
  getDowngradeTarget,
  getModelById,
  type ModelPricing,
  type ModelTier,
  type ProviderId,
} from "@/lib/models";

export const TOKENS_PER_MILLION = 1_000_000;
export const ROUTING_SHARE_TOLERANCE = 1e-4;
/**
 * Default ratio of cache-write tokens relative to cached-read tokens when
 * `cacheWriteRate` is not explicitly provided on a workload line (1 write per
 * 10 cached reads, bounded by remaining non-hit input tokens).
 */
export const DEFAULT_CACHE_WRITE_TO_READ_RATIO = 0.1;

export interface RoutingSplitEntry {
  modelId: string;
  /** Fraction of workload routed to this model (0-1). All shares must sum to 1.0. */
  share: number;
}

export interface WorkloadLine {
  id: string;
  name: string;
  modelId: string;
  monthlyInputTokens: number;
  monthlyOutputTokens: number;
  /** Fraction of input tokens served from prompt cache (0-1) */
  cacheHitRate: number;
  /** Fraction of requests/tokens eligible for async batch API pricing (0-1) */
  batchEligibleRate: number;
  /**
   * Optional explicit fraction of input tokens written to cache (0-1).
   * When omitted and cacheHitRate > 0, defaults to
   * min(1 - cacheHitRate, cacheHitRate * DEFAULT_CACHE_WRITE_TO_READ_RATIO).
   */
  cacheWriteRate?: number;
  /** Optional multi-model routing split whose shares must sum to 1.0 (±1e-4) */
  routingSplit?: RoutingSplitEntry[];
}

export interface InputTokenPartition {
  totalInputTokens: number;
  uncachedInputTokens: number;
  cachedReadTokens: number;
  cacheWriteTokens: number;
}

export interface SavingsBreakdown {
  caching: number;
  batching: number;
  routing: number;
  downgrade: number;
}

export interface DowngradeSuggestion {
  lineId: string;
  lineName: string;
  provider: ProviderId;
  currentModelId: string;
  currentModelName: string;
  currentTier: ModelTier;
  suggestedModelId: string;
  suggestedModelName: string;
  suggestedTier: ModelTier;
  currentOptimizedMonthlyCost: number;
  projectedMonthlyCost: number;
  monthlySavings: number;
  annualSavings: number;
  savingsPct: number;
}

export interface LineCostResult {
  id: string;
  name: string;
  modelId: string;
  modelName: string;
  provider: ProviderId;
  tier: ModelTier;
  inputPartition: InputTokenPartition;
  monthlyOutputTokens: number;
  baselineMonthlyCost: number;
  optimizedMonthlyCost: number;
  baselineAnnualCost: number;
  optimizedAnnualCost: number;
  /** Direct monthly savings from active optimizations (routing + caching + batching) */
  monthlySavings: number;
  annualSavings: number;
  savingsPct: number;
  savingsBreakdown: SavingsBreakdown;
  downgradeSuggestion: DowngradeSuggestion | null;
}

export interface CostAnalysisResult {
  lines: LineCostResult[];
  totalBaselineMonthlyCost: number;
  totalOptimizedMonthlyCost: number;
  totalBaselineAnnualCost: number;
  totalOptimizedAnnualCost: number;
  totalMonthlySavings: number;
  totalAnnualSavings: number;
  totalSavingsPct: number;
  /** Total monthly spend if every eligible downgrade suggestion is also adopted */
  totalProjectedMonthlyWithDowngrades: number;
  totalProjectedAnnualWithDowngrades: number;
  savingsBreakdown: SavingsBreakdown;
  downgradeSuggestions: DowngradeSuggestion[];
}

function normalizeZero(value: number): number {
  return Object.is(value, -0) || Math.abs(value) < 1e-12 ? 0 : value;
}

function assertNonNegativeFinite(value: number, fieldName: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${fieldName} must be a non-negative finite number`);
  }
}

function assertRate(value: number, fieldName: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`${fieldName} must be a finite number between 0 and 1`);
  }
}

/**
 * Partition monthly input tokens into three mutually exclusive, exhaustive
 * buckets: cached reads, cache writes, and uncached input tokens.
 */
export function partitionInputTokens(
  monthlyInputTokens: number,
  cacheHitRate: number,
  cacheWriteRate?: number,
): InputTokenPartition {
  assertNonNegativeFinite(monthlyInputTokens, "monthlyInputTokens");
  assertRate(cacheHitRate, "cacheHitRate");

  let effectiveWriteRate: number;
  if (cacheWriteRate !== undefined) {
    assertRate(cacheWriteRate, "cacheWriteRate");
    if (cacheHitRate + cacheWriteRate > 1 + ROUTING_SHARE_TOLERANCE) {
      throw new Error(
        `cacheHitRate (${cacheHitRate}) + cacheWriteRate (${cacheWriteRate}) cannot exceed 1.0`,
      );
    }
    effectiveWriteRate = Math.min(cacheWriteRate, Math.max(0, 1 - cacheHitRate));
  } else if (cacheHitRate === 0) {
    effectiveWriteRate = 0;
  } else {
    effectiveWriteRate = Math.min(
      1 - cacheHitRate,
      cacheHitRate * DEFAULT_CACHE_WRITE_TO_READ_RATIO,
    );
  }

  const cachedReadTokens = normalizeZero(monthlyInputTokens * cacheHitRate);
  const cacheWriteTokens = normalizeZero(monthlyInputTokens * effectiveWriteRate);
  const uncachedInputTokens = normalizeZero(
    Math.max(0, monthlyInputTokens - cachedReadTokens - cacheWriteTokens),
  );

  return {
    totalInputTokens: normalizeZero(monthlyInputTokens),
    uncachedInputTokens,
    cachedReadTokens,
    cacheWriteTokens,
  };
}

function validateAndResolveRoutingSplit(
  line: WorkloadLine,
): Array<{ model: ModelPricing; share: number }> {
  if (line.routingSplit === undefined) {
    return [{ model: getModelById(line.modelId), share: 1 }];
  }

  if (line.routingSplit.length === 0) {
    throw new Error(
      `routingSplit for workload "${line.id}" cannot be empty; shares must sum to 1.0`,
    );
  }

  let totalShare = 0;
  const resolved: Array<{ model: ModelPricing; share: number }> = [];

  for (const entry of line.routingSplit) {
    assertRate(entry.share, `routingSplit share for "${entry.modelId}"`);
    const model = getModelById(entry.modelId);
    totalShare += entry.share;
    resolved.push({ model, share: entry.share });
  }

  if (Math.abs(totalShare - 1.0) > ROUTING_SHARE_TOLERANCE) {
    throw new Error(
      `routingSplit shares for workload "${line.id}" must sum to 1.0 (±${ROUTING_SHARE_TOLERANCE}), received ${totalShare}`,
    );
  }

  return resolved;
}

function calculateUnoptimizedModelCost(
  model: ModelPricing,
  monthlyInputTokens: number,
  monthlyOutputTokens: number,
): number {
  const inputCost = (monthlyInputTokens / TOKENS_PER_MILLION) * model.inputPer1M;
  const outputCost = (monthlyOutputTokens / TOKENS_PER_MILLION) * model.outputPer1M;
  return normalizeZero(inputCost + outputCost);
}

function calculateCachedModelCost(
  model: ModelPricing,
  partition: InputTokenPartition,
  monthlyOutputTokens: number,
): number {
  const uncachedInputCost =
    (partition.uncachedInputTokens / TOKENS_PER_MILLION) * model.inputPer1M;
  const cachedReadCost =
    (partition.cachedReadTokens / TOKENS_PER_MILLION) * model.cachedReadPer1M;
  const cacheWriteCost =
    (partition.cacheWriteTokens / TOKENS_PER_MILLION) * model.cacheWritePer1M;
  const outputCost = (monthlyOutputTokens / TOKENS_PER_MILLION) * model.outputPer1M;
  return normalizeZero(
    uncachedInputCost + cachedReadCost + cacheWriteCost + outputCost,
  );
}

function applyBatchDiscount(
  preBatchCost: number,
  batchEligibleRate: number,
  batchDiscountPct: number,
): number {
  const discountFraction = batchDiscountPct / 100;
  const realTimeCost = preBatchCost * (1 - batchEligibleRate);
  const batchCost = preBatchCost * batchEligibleRate * (1 - discountFraction);
  return normalizeZero(realTimeCost + batchCost);
}

export function calculateLineCost(line: WorkloadLine): LineCostResult {
  assertNonNegativeFinite(line.monthlyInputTokens, "monthlyInputTokens");
  assertNonNegativeFinite(line.monthlyOutputTokens, "monthlyOutputTokens");
  assertRate(line.cacheHitRate, "cacheHitRate");
  assertRate(line.batchEligibleRate, "batchEligibleRate");

  const baseModel = getModelById(line.modelId);
  const splits = validateAndResolveRoutingSplit(line);
  const inputPartition = partitionInputTokens(
    line.monthlyInputTokens,
    line.cacheHitRate,
    line.cacheWriteRate,
  );

  // 1. Baseline: primary model, no routing split, no caching, no batching
  const baselineMonthlyCost = calculateUnoptimizedModelCost(
    baseModel,
    line.monthlyInputTokens,
    line.monthlyOutputTokens,
  );

  // 2. Step A: Apply routing split (weighted strictly by validated shares)
  let afterRoutingCost = 0;
  for (const { model, share } of splits) {
    afterRoutingCost +=
      share *
      calculateUnoptimizedModelCost(
        model,
        line.monthlyInputTokens,
        line.monthlyOutputTokens,
      );
  }
  afterRoutingCost = normalizeZero(afterRoutingCost);

  // 3. Step B: Apply input token cache partitioning across each routed model
  let afterCachingCost = 0;
  const splitAfterCachingCosts: Array<{ model: ModelPricing; cost: number }> = [];
  for (const { model, share } of splits) {
    const splitCachedCost =
      share *
      calculateCachedModelCost(model, inputPartition, line.monthlyOutputTokens);
    afterCachingCost += splitCachedCost;
    splitAfterCachingCosts.push({ model, cost: splitCachedCost });
  }
  afterCachingCost = normalizeZero(afterCachingCost);

  // 4. Step C: Apply batch discount strictly to batchEligibleRate fraction
  let optimizedMonthlyCost = 0;
  for (const { model, cost } of splitAfterCachingCosts) {
    optimizedMonthlyCost += applyBatchDiscount(
      cost,
      line.batchEligibleRate,
      model.batchDiscountPct,
    );
  }
  optimizedMonthlyCost = normalizeZero(optimizedMonthlyCost);

  // Non-overlapping telescoping savings attribution
  const routingSavings = normalizeZero(
    Math.max(0, baselineMonthlyCost - afterRoutingCost),
  );
  const cachingSavings = normalizeZero(
    Math.max(0, afterRoutingCost - afterCachingCost),
  );
  const batchingSavings = normalizeZero(
    Math.max(0, afterCachingCost - optimizedMonthlyCost),
  );

  // 5. Downgrade suggestion (one tier down within same provider, evaluated with
  //    the workload's caching & batching profile so savings never double-count)
  const downgradeTarget = getDowngradeTarget(baseModel);
  let downgradeSuggestion: DowngradeSuggestion | null = null;
  let downgradeSavings = 0;

  if (downgradeTarget && baselineMonthlyCost > 0) {
    const targetCachedCost = calculateCachedModelCost(
      downgradeTarget,
      inputPartition,
      line.monthlyOutputTokens,
    );
    const projectedMonthlyCost = applyBatchDiscount(
      targetCachedCost,
      line.batchEligibleRate,
      downgradeTarget.batchDiscountPct,
    );

    const rawDowngradeSavings = optimizedMonthlyCost - projectedMonthlyCost;
    if (rawDowngradeSavings > 1e-12) {
      downgradeSavings = normalizeZero(rawDowngradeSavings);
      const downgradePct =
        optimizedMonthlyCost > 0
          ? normalizeZero((downgradeSavings / optimizedMonthlyCost) * 100)
          : 0;

      downgradeSuggestion = {
        lineId: line.id,
        lineName: line.name,
        provider: baseModel.provider,
        currentModelId: baseModel.id,
        currentModelName: baseModel.name,
        currentTier: baseModel.tier,
        suggestedModelId: downgradeTarget.id,
        suggestedModelName: downgradeTarget.name,
        suggestedTier: downgradeTarget.tier,
        currentOptimizedMonthlyCost: optimizedMonthlyCost,
        projectedMonthlyCost,
        monthlySavings: downgradeSavings,
        annualSavings: normalizeZero(downgradeSavings * 12),
        savingsPct: downgradePct,
      };
    }
  }

  const monthlySavings = normalizeZero(
    Math.max(0, baselineMonthlyCost - optimizedMonthlyCost),
  );
  const savingsPct =
    baselineMonthlyCost > 0
      ? normalizeZero((monthlySavings / baselineMonthlyCost) * 100)
      : 0;

  return {
    id: line.id,
    name: line.name,
    modelId: baseModel.id,
    modelName: baseModel.name,
    provider: baseModel.provider,
    tier: baseModel.tier,
    inputPartition,
    monthlyOutputTokens: normalizeZero(line.monthlyOutputTokens),
    baselineMonthlyCost,
    optimizedMonthlyCost,
    baselineAnnualCost: normalizeZero(baselineMonthlyCost * 12),
    optimizedAnnualCost: normalizeZero(optimizedMonthlyCost * 12),
    monthlySavings,
    annualSavings: normalizeZero(monthlySavings * 12),
    savingsPct,
    savingsBreakdown: {
      caching: cachingSavings,
      batching: batchingSavings,
      routing: routingSavings,
      downgrade: downgradeSavings,
    },
    downgradeSuggestion,
  };
}

export function analyzeWorkloadCosts(lines: WorkloadLine[]): CostAnalysisResult {
  const lineResults = lines.map((line) => calculateLineCost(line));

  let totalBaselineMonthlyCost = 0;
  let totalOptimizedMonthlyCost = 0;
  let totalCachingSavings = 0;
  let totalBatchingSavings = 0;
  let totalRoutingSavings = 0;
  let totalDowngradeSavings = 0;
  const downgradeSuggestions: DowngradeSuggestion[] = [];

  for (const result of lineResults) {
    totalBaselineMonthlyCost += result.baselineMonthlyCost;
    totalOptimizedMonthlyCost += result.optimizedMonthlyCost;
    totalCachingSavings += result.savingsBreakdown.caching;
    totalBatchingSavings += result.savingsBreakdown.batching;
    totalRoutingSavings += result.savingsBreakdown.routing;
    totalDowngradeSavings += result.savingsBreakdown.downgrade;

    if (result.downgradeSuggestion) {
      downgradeSuggestions.push(result.downgradeSuggestion);
    }
  }

  totalBaselineMonthlyCost = normalizeZero(totalBaselineMonthlyCost);
  totalOptimizedMonthlyCost = normalizeZero(totalOptimizedMonthlyCost);
  totalCachingSavings = normalizeZero(totalCachingSavings);
  totalBatchingSavings = normalizeZero(totalBatchingSavings);
  totalRoutingSavings = normalizeZero(totalRoutingSavings);
  totalDowngradeSavings = normalizeZero(totalDowngradeSavings);

  const totalMonthlySavings = normalizeZero(
    Math.max(0, totalBaselineMonthlyCost - totalOptimizedMonthlyCost),
  );
  const totalSavingsPct =
    totalBaselineMonthlyCost > 0
      ? normalizeZero((totalMonthlySavings / totalBaselineMonthlyCost) * 100)
      : 0;

  const totalProjectedMonthlyWithDowngrades = normalizeZero(
    Math.max(0, totalOptimizedMonthlyCost - totalDowngradeSavings),
  );

  return {
    lines: lineResults,
    totalBaselineMonthlyCost,
    totalOptimizedMonthlyCost,
    totalBaselineAnnualCost: normalizeZero(totalBaselineMonthlyCost * 12),
    totalOptimizedAnnualCost: normalizeZero(totalOptimizedMonthlyCost * 12),
    totalMonthlySavings,
    totalAnnualSavings: normalizeZero(totalMonthlySavings * 12),
    totalSavingsPct,
    totalProjectedMonthlyWithDowngrades,
    totalProjectedAnnualWithDowngrades: normalizeZero(
      totalProjectedMonthlyWithDowngrades * 12,
    ),
    savingsBreakdown: {
      caching: totalCachingSavings,
      batching: totalBatchingSavings,
      routing: totalRoutingSavings,
      downgrade: totalDowngradeSavings,
    },
    downgradeSuggestions,
  };
}
