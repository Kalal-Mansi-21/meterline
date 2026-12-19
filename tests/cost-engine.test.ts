import { describe, expect, it } from "vitest";
import {
  analyzeWorkloadCosts,
  calculateLineCost,
  type WorkloadLine,
} from "@/lib/cost-engine";
import { getModelById } from "@/lib/models";

describe("Meterline deterministic cost engine", () => {
  it("1. computes baseline input/output pricing accurately with zero optimizations", () => {
    const line: WorkloadLine = {
      id: "line-baseline",
      name: "Support Chat",
      modelId: "openai-gpt-4.1", // $2.00 / 1M input, $8.00 / 1M output
      monthlyInputTokens: 10_000_000,
      monthlyOutputTokens: 2_500_000,
      cacheHitRate: 0,
      batchEligibleRate: 0,
    };

    const result = analyzeWorkloadCosts([line]);
    const item = result.lines[0];

    // Expected: (10M * $2) + (2.5M * $8) = $20 + $20 = $40/mo, $480/yr
    expect(item.baselineMonthlyCost).toBeCloseTo(40, 6);
    expect(item.optimizedMonthlyCost).toBeCloseTo(40, 6);
    expect(item.baselineAnnualCost).toBeCloseTo(480, 6);
    expect(item.optimizedAnnualCost).toBeCloseTo(480, 6);
    expect(item.savingsBreakdown.caching).toBe(0);
    expect(item.savingsBreakdown.batching).toBe(0);
    expect(item.savingsBreakdown.routing).toBe(0);
    expect(item.monthlySavings).toBe(0);
    expect(result.totalBaselineMonthlyCost).toBeCloseTo(40, 6);
    expect(result.totalOptimizedMonthlyCost).toBeCloseTo(40, 6);
  });

  it("2. partitions input tokens into uncached, cached read, and cache write without double-counting", () => {
    const model = getModelById("anthropic-claude-sonnet-4");
    // Anthropic Claude Sonnet 4: input $3.00, output $15.00, cachedRead $0.30, cacheWrite $3.75
    const line: WorkloadLine = {
      id: "line-cache",
      name: "RAG Document Q&A",
      modelId: model.id,
      monthlyInputTokens: 20_000_000,
      monthlyOutputTokens: 2_000_000,
      cacheHitRate: 0.6,
      cacheWriteRate: 0.1,
      batchEligibleRate: 0,
    };

    const item = calculateLineCost(line);

    // Exact partition: 30% uncached (6M), 60% cached read (12M), 10% cache write (2M)
    expect(item.inputPartition.uncachedInputTokens).toBeCloseTo(6_000_000, 6);
    expect(item.inputPartition.cachedReadTokens).toBeCloseTo(12_000_000, 6);
    expect(item.inputPartition.cacheWriteTokens).toBeCloseTo(2_000_000, 6);
    expect(
      item.inputPartition.uncachedInputTokens +
        item.inputPartition.cachedReadTokens +
        item.inputPartition.cacheWriteTokens,
    ).toBeCloseTo(line.monthlyInputTokens, 6);

    // Baseline: (20 * 3.00) + (2 * 15.00) = $60 + $30 = $90.00
    expect(item.baselineMonthlyCost).toBeCloseTo(90, 6);

    // After caching: (6 * 3.00) + (12 * 0.30) + (2 * 3.75) + (2 * 15.00)
    //              = 18.00 + 3.60 + 7.50 + 30.00 = $59.10
    expect(item.optimizedMonthlyCost).toBeCloseTo(59.1, 6);
    expect(item.savingsBreakdown.caching).toBeCloseTo(30.9, 6);
    expect(item.savingsBreakdown.batching).toBe(0);
    expect(item.savingsBreakdown.routing).toBe(0);
  });

  it("3. applies batch discount strictly to the batchEligibleRate fraction", () => {
    const line: WorkloadLine = {
      id: "line-batch",
      name: "Nightly Classification",
      modelId: "openai-gpt-4.1", // $2 input, $8 output, 50% batch discount
      monthlyInputTokens: 10_000_000,
      monthlyOutputTokens: 5_000_000,
      cacheHitRate: 0,
      batchEligibleRate: 0.4,
    };

    const item = calculateLineCost(line);

    // Baseline: (10 * $2) + (5 * $8) = $20 + $40 = $60.00
    // 60% non-batch pays full: $60 * 0.60 = $36.00
    // 40% batch-eligible gets 50% off: $60 * 0.40 * 0.50 = $12.00
    // Optimized total = $48.00; batching savings = $12.00
    expect(item.baselineMonthlyCost).toBeCloseTo(60, 6);
    expect(item.optimizedMonthlyCost).toBeCloseTo(48, 6);
    expect(item.savingsBreakdown.batching).toBeCloseTo(12, 6);
    expect(item.savingsBreakdown.caching).toBe(0);
  });

  it("4. weights routingSplit accurately across flagship/mid/small models and throws on invalid shares", () => {
    const validLine: WorkloadLine = {
      id: "line-routing",
      name: "Tiered Assistant Router",
      modelId: "openai-gpt-4.1", // Baseline flagship: $2 in / $8 out
      monthlyInputTokens: 10_000_000,
      monthlyOutputTokens: 2_000_000,
      cacheHitRate: 0,
      batchEligibleRate: 0,
      routingSplit: [
        { modelId: "openai-gpt-4.1", share: 0.2 }, // 20% flagship
        { modelId: "openai-gpt-4.1-mini", share: 0.5 }, // 50% mid ($0.40 / $1.60)
        { modelId: "openai-gpt-4.1-nano", share: 0.3 }, // 30% small ($0.10 / $0.40)
      ],
    };

    const item = calculateLineCost(validLine);

    // Baseline (100% GPT-4.1): (10 * 2) + (2 * 8) = $36.00
    // Split costs:
    //   flagship 20%: 0.2 * 36.00 = $7.20
    //   mid 50%:      0.5 * ((10 * 0.40) + (2 * 1.60)) = 0.5 * 7.20 = $3.60
    //   small 30%:    0.3 * ((10 * 0.10) + (2 * 0.40)) = 0.3 * 1.80 = $0.54
    // Weighted total = $11.34; routing savings = $36.00 - $11.34 = $24.66
    expect(item.baselineMonthlyCost).toBeCloseTo(36, 6);
    expect(item.optimizedMonthlyCost).toBeCloseTo(11.34, 6);
    expect(item.savingsBreakdown.routing).toBeCloseTo(24.66, 6);

    const invalidSumLine: WorkloadLine = {
      ...validLine,
      routingSplit: [
        { modelId: "openai-gpt-4.1", share: 0.5 },
        { modelId: "openai-gpt-4.1-mini", share: 0.3 },
      ],
    };
    expect(() => calculateLineCost(invalidSumLine)).toThrow(
      /must sum to 1\.0/i,
    );

    const slightlyOffLine: WorkloadLine = {
      ...validLine,
      routingSplit: [
        { modelId: "openai-gpt-4.1", share: 0.5 },
        { modelId: "openai-gpt-4.1-mini", share: 0.501 },
      ],
    };
    expect(() => calculateLineCost(slightlyOffLine)).toThrow(
      /must sum to 1\.0/i,
    );
  });

  it("5. ensures combined caching + batching + downgrade savings never exceed baseline and never go negative", () => {
    const line: WorkloadLine = {
      id: "line-combined",
      name: "Heavy Flagship Pipeline",
      modelId: "anthropic-claude-opus-4", // Flagship ($15 / $75), downgrades to Sonnet 4 ($3 / $15)
      monthlyInputTokens: 50_000_000,
      monthlyOutputTokens: 10_000_000,
      cacheHitRate: 0.85,
      batchEligibleRate: 0.9,
    };

    const result = analyzeWorkloadCosts([line]);
    const item = result.lines[0];
    const combinedSavings =
      item.savingsBreakdown.routing +
      item.savingsBreakdown.caching +
      item.savingsBreakdown.batching +
      item.savingsBreakdown.downgrade;

    expect(item.baselineMonthlyCost).toBeGreaterThan(0);
    expect(item.savingsBreakdown.caching).toBeGreaterThanOrEqual(0);
    expect(item.savingsBreakdown.batching).toBeGreaterThanOrEqual(0);
    expect(item.savingsBreakdown.routing).toBeGreaterThanOrEqual(0);
    expect(item.savingsBreakdown.downgrade).toBeGreaterThanOrEqual(0);

    // Combined savings are strictly bounded by baseline cost (no double-counting).
    expect(item.monthlySavings).toBeGreaterThanOrEqual(0);
    expect(item.monthlySavings).toBeLessThanOrEqual(item.baselineMonthlyCost);
    expect(combinedSavings).toBeGreaterThanOrEqual(0);
    expect(combinedSavings).toBeLessThanOrEqual(item.baselineMonthlyCost);

    // Resulting optimized and projected downgrade costs remain non-negative.
    expect(item.optimizedMonthlyCost).toBeGreaterThanOrEqual(0);
    expect(result.totalProjectedMonthlyWithDowngrades).toBeGreaterThanOrEqual(0);

    // Exact waterfall conservation: baseline = projectedWithDowngrade + combinedSavings
    expect(
      result.totalProjectedMonthlyWithDowngrades + combinedSavings,
    ).toBeCloseTo(item.baselineMonthlyCost, 6);
    expect(item.downgradeSuggestion?.suggestedModelId).toBe(
      "anthropic-claude-sonnet-4",
    );
  });

  it("6. handles zero-token workloads cleanly returning $0 with no NaN values", () => {
    const line: WorkloadLine = {
      id: "line-zero",
      name: "Idle Endpoint",
      modelId: "google-gemini-2.5-pro",
      monthlyInputTokens: 0,
      monthlyOutputTokens: 0,
      cacheHitRate: 0.75,
      batchEligibleRate: 0.5,
    };

    const result = analyzeWorkloadCosts([line]);
    const item = result.lines[0];

    expect(item.baselineMonthlyCost).toBe(0);
    expect(item.optimizedMonthlyCost).toBe(0);
    expect(item.baselineAnnualCost).toBe(0);
    expect(item.optimizedAnnualCost).toBe(0);
    expect(item.monthlySavings).toBe(0);
    expect(item.annualSavings).toBe(0);
    expect(item.savingsPct).toBe(0);
    expect(item.savingsBreakdown.caching).toBe(0);
    expect(item.savingsBreakdown.batching).toBe(0);
    expect(item.savingsBreakdown.routing).toBe(0);
    expect(item.savingsBreakdown.downgrade).toBe(0);

    expect(Number.isNaN(result.totalSavingsPct)).toBe(false);
    expect(Number.isNaN(item.savingsPct)).toBe(false);
    expect(result.totalBaselineMonthlyCost).toBe(0);
    expect(result.totalOptimizedMonthlyCost).toBe(0);
    expect(result.totalProjectedMonthlyWithDowngrades).toBe(0);
    expect(result.totalSavingsPct).toBe(0);
  });
});
