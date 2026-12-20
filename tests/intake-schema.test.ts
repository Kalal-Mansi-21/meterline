import { describe, expect, it } from "vitest";
import { analyzeWorkloadCosts } from "@/lib/cost-engine";
import { IntakeResponseSchema } from "@/lib/schema";

describe("Meterline intake Zod schema validation", () => {
  it("1. parses valid AI JSON output cleanly and feeds into the cost engine", () => {
    const validPayload = {
      lines: [
        {
          id: "support-bot",
          name: "Customer Support Bot",
          providerId: "openai",
          modelId: "openai-gpt-4.1",
          monthlyInputTokens: 50_000_000,
          monthlyOutputTokens: 10_000_000,
          cacheHitRate: 0.4,
          batchEligibleRate: 0,
        },
        {
          id: "routed-triage",
          name: "Tiered Triage Pipeline",
          providerId: "anthropic",
          modelId: "anthropic-claude-sonnet-4",
          monthlyInputTokens: 20_000_000,
          monthlyOutputTokens: 4_000_000,
          cacheHitRate: 0.5,
          batchEligibleRate: 0.3,
          routingSplit: [
            { modelId: "anthropic-claude-sonnet-4", share: 0.3 },
            { modelId: "anthropic-claude-3.5-haiku", share: 0.7 },
          ],
        },
      ],
      assumptions: [
        "Mapped GPT-4o to openai-gpt-4.1 as the closest OpenAI flagship model.",
      ],
    };

    const parsed = IntakeResponseSchema.safeParse(validPayload);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    expect(parsed.data.lines).toHaveLength(2);
    expect(parsed.data.assumptions).toHaveLength(1);

    // Validated lines pass directly into the deterministic engine without errors
    const analysis = analyzeWorkloadCosts(parsed.data.lines);
    expect(analysis.totalBaselineMonthlyCost).toBeGreaterThan(0);
    expect(analysis.totalOptimizedMonthlyCost).toBeLessThan(
      analysis.totalBaselineMonthlyCost,
    );
  });

  it("2. rejects out-of-range rates, negative tokens, unknown modelId, and mismatched providerId", () => {
    const baseLine = {
      id: "line-1",
      name: "Core Chat",
      providerId: "openai",
      modelId: "openai-gpt-4.1",
      monthlyInputTokens: 10_000_000,
      monthlyOutputTokens: 2_000_000,
      cacheHitRate: 0.2,
      batchEligibleRate: 0.1,
    };

    // cacheHitRate > 1
    expect(
      IntakeResponseSchema.safeParse({
        lines: [{ ...baseLine, cacheHitRate: 1.5 }],
      }).success,
    ).toBe(false);

    // batchEligibleRate < 0
    expect(
      IntakeResponseSchema.safeParse({
        lines: [{ ...baseLine, batchEligibleRate: -0.1 }],
      }).success,
    ).toBe(false);

    // Negative input tokens
    expect(
      IntakeResponseSchema.safeParse({
        lines: [{ ...baseLine, monthlyInputTokens: -500 }],
      }).success,
    ).toBe(false);

    // Negative output tokens
    expect(
      IntakeResponseSchema.safeParse({
        lines: [{ ...baseLine, monthlyOutputTokens: -1 }],
      }).success,
    ).toBe(false);

    // Unknown modelId not in the 18-model catalog
    expect(
      IntakeResponseSchema.safeParse({
        lines: [{ ...baseLine, modelId: "openai-gpt-99-ultra" }],
      }).success,
    ).toBe(false);

    // providerId does not match modelId's actual provider
    expect(
      IntakeResponseSchema.safeParse({
        lines: [
          {
            ...baseLine,
            providerId: "anthropic",
            modelId: "openai-gpt-4.1",
          },
        ],
      }).success,
    ).toBe(false);
  });

  it("3. rejects invalid routingSplit shares that do not sum to 1.0", () => {
    const baseLine = {
      id: "router-1",
      name: "Multi-Tier Router",
      providerId: "openai",
      modelId: "openai-gpt-4.1",
      monthlyInputTokens: 15_000_000,
      monthlyOutputTokens: 3_000_000,
      cacheHitRate: 0,
      batchEligibleRate: 0,
    };

    // Sum < 1.0 (0.85)
    const underSum = IntakeResponseSchema.safeParse({
      lines: [
        {
          ...baseLine,
          routingSplit: [
            { modelId: "openai-gpt-4.1", share: 0.35 },
            { modelId: "openai-gpt-4.1-mini", share: 0.5 },
          ],
        },
      ],
    });
    expect(underSum.success).toBe(false);

    // Sum > 1.0 (1.15)
    const overSum = IntakeResponseSchema.safeParse({
      lines: [
        {
          ...baseLine,
          routingSplit: [
            { modelId: "openai-gpt-4.1", share: 0.65 },
            { modelId: "openai-gpt-4.1-mini", share: 0.5 },
          ],
        },
      ],
    });
    expect(overSum.success).toBe(false);

    // Empty routingSplit array
    const emptySplit = IntakeResponseSchema.safeParse({
      lines: [{ ...baseLine, routingSplit: [] }],
    });
    expect(emptySplit.success).toBe(false);
  });

  it("4. rejects blank workload names and cache partitions exceeding 100%", () => {
    const blankName = IntakeResponseSchema.safeParse({
      lines: [
        {
          id: "line-blank",
          name: "   ",
          modelId: "google-gemini-2.5-flash",
          monthlyInputTokens: 1_000_000,
          monthlyOutputTokens: 200_000,
          cacheHitRate: 0,
          batchEligibleRate: 0,
        },
      ],
    });
    expect(blankName.success).toBe(false);

    const overflowCache = IntakeResponseSchema.safeParse({
      lines: [
        {
          id: "line-cache-overflow",
          name: "Overflow Cache",
          modelId: "anthropic-claude-sonnet-4",
          monthlyInputTokens: 1_000_000,
          monthlyOutputTokens: 200_000,
          cacheHitRate: 0.8,
          cacheWriteRate: 0.3,
          batchEligibleRate: 0,
        },
      ],
    });
    expect(overflowCache.success).toBe(false);
  });

  it("5. validates DeepSeek V3 RAG workload with 0% caching and 30% batch eligibility", () => {
    const deepSeekPayload = {
      lines: [
        {
          id: "internal-rag-search-pipeline",
          name: "Internal RAG search pipeline",
          providerId: "deepseek",
          modelId: "deepseek-v3",
          monthlyInputTokens: 80_000_000,
          monthlyOutputTokens: 5_000_000,
          cacheHitRate: 0,
          batchEligibleRate: 0.3,
        },
      ],
      assumptions: [
        "Mapped DeepSeek V3 to deepseek-v3.",
        "Applied 30% batchEligibleRate (DeepSeek catalog batch discount is 0%).",
      ],
    };

    const parsed = IntakeResponseSchema.safeParse(deepSeekPayload);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const analysis = analyzeWorkloadCosts(parsed.data.lines);
    // 80M * $0.27 ($21.60) + 5M * $1.10 ($5.50) = $27.10/mo; 0% batch discount on DeepSeek
    expect(analysis.totalBaselineMonthlyCost).toBeCloseTo(27.1, 6);
    expect(analysis.totalOptimizedMonthlyCost).toBeCloseTo(27.1, 6);
    expect(analysis.savingsBreakdown.batching).toBe(0);
    expect(analysis.downgradeSuggestions[0]?.suggestedModelId).toBe(
      "deepseek-v3-lite",
    );
  });
});

