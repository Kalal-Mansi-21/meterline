import { beforeEach, describe, expect, it } from "vitest";
import {
  checkRateLimit,
  enforceRouteLimits,
  resetRateLimiterForTests,
} from "@/lib/rate-limit";
import { LeadCaptureSchema, ShareSnapshotSchema } from "@/lib/schema";
import {
  decodeStatelessShare,
  encodeStatelessShare,
  getShareSnapshot,
} from "@/lib/storage";

const SAMPLE_LINE = {
  id: "support-bot",
  name: "Customer Support Bot",
  providerId: "openai" as const,
  modelId: "openai-gpt-4.1",
  monthlyInputTokens: 50_000_000,
  monthlyOutputTokens: 10_000_000,
  cacheHitRate: 0.4,
  batchEligibleRate: 0,
};

describe("Lead capture, share schema, and rate limiting", () => {
  beforeEach(() => {
    resetRateLimiterForTests();
  });

  it("1. validates valid lead capture payloads and rejects invalid emails or empty workloads", () => {
    const valid = LeadCaptureSchema.safeParse({
      email: "founder@acme.ai",
      company: "Acme AI",
      lines: [SAMPLE_LINE],
      shareId: "abc12345",
    });
    expect(valid.success).toBe(true);

    const invalidEmail = LeadCaptureSchema.safeParse({
      email: "not-an-email",
      lines: [SAMPLE_LINE],
    });
    expect(invalidEmail.success).toBe(false);

    const emptyLines = LeadCaptureSchema.safeParse({
      email: "founder@acme.ai",
      lines: [],
    });
    expect(emptyLines.success).toBe(false);
  });

  it("2. validates share snapshot payloads and rejects malformed lines", () => {
    const valid = ShareSnapshotSchema.safeParse({
      title: "Q4 Support Stack",
      lines: [SAMPLE_LINE],
    });
    expect(valid.success).toBe(true);

    const invalidModel = ShareSnapshotSchema.safeParse({
      lines: [{ ...SAMPLE_LINE, modelId: "unknown-model-x" }],
    });
    expect(invalidModel.success).toBe(false);
  });

  it("3. enforces per-IP rate limits and resets after window expiration", () => {
    const t0 = 1_700_000_000_000;
    const config = { limit: 2, windowMs: 60_000 };

    const first = checkRateLimit("ip:leads:1.2.3.4", config, t0);
    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(1);

    const second = checkRateLimit("ip:leads:1.2.3.4", config, t0 + 1_000);
    expect(second.allowed).toBe(true);
    expect(second.remaining).toBe(0);

    const third = checkRateLimit("ip:leads:1.2.3.4", config, t0 + 2_000);
    expect(third.allowed).toBe(false);
    expect(third.reason).toBe("ip_rate_limit");
    expect(third.retryAfterSeconds).toBeGreaterThan(0);

    // After window expires, requests are allowed again
    const afterWindow = checkRateLimit(
      "ip:leads:1.2.3.4",
      config,
      t0 + 60_001,
    );
    expect(afterWindow.allowed).toBe(true);
  });

  it("4. enforces global request-cap guard across distinct client IPs", () => {
    const t0 = 1_700_000_000_000;
    const guard = {
      routeName: "intake",
      perIp: { limit: 10, windowMs: 60_000 },
      globalCap: { limit: 2, windowMs: 60_000 },
    };

    const reqA = new Request("http://localhost:3000/api/intake", {
      headers: { "x-forwarded-for": "10.0.0.1" },
    });
    const reqB = new Request("http://localhost:3000/api/intake", {
      headers: { "x-forwarded-for": "10.0.0.2" },
    });
    const reqC = new Request("http://localhost:3000/api/intake", {
      headers: { "x-forwarded-for": "10.0.0.3" },
    });

    expect(enforceRouteLimits(reqA, guard, t0).allowed).toBe(true);
    expect(enforceRouteLimits(reqB, guard, t0 + 100).allowed).toBe(true);

    const blocked = enforceRouteLimits(reqC, guard, t0 + 200);
    expect(blocked.allowed).toBe(false);
    expect(blocked.reason).toBe("global_request_cap");
  });

  it("5. encodes and decodes stateless share links accurately without Supabase", async () => {
    const encoded = encodeStatelessShare(
      [
        SAMPLE_LINE,
        {
          id: "rag-router",
          name: "Tiered RAG",
          modelId: "anthropic-claude-sonnet-4",
          monthlyInputTokens: 20_000_000,
          monthlyOutputTokens: 4_000_000,
          cacheHitRate: 0.5,
          batchEligibleRate: 0.25,
          routingSplit: [
            { modelId: "anthropic-claude-sonnet-4", share: 0.3 },
            { modelId: "anthropic-claude-3.5-haiku", share: 0.7 },
          ],
        },
      ],
      "Production Stack",
    );

    expect(encoded.startsWith("s1_")).toBe(true);
    const decoded = await getShareSnapshot(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded?.title).toBe("Production Stack");
    expect(decoded?.lines).toHaveLength(2);
    expect(decoded?.lines[1]?.routingSplit).toHaveLength(2);

    // LeadCaptureSchema accepts stateless shareId values
    const leadWithStatelessShare = LeadCaptureSchema.safeParse({
      email: "founder@acme.ai",
      lines: [SAMPLE_LINE],
      shareId: encoded,
    });
    expect(leadWithStatelessShare.success).toBe(true);
  });

  it("6. rejects malformed or tampered stateless share IDs", () => {
    expect(decodeStatelessShare("s1_not-valid-deflate")).toBeNull();
    expect(decodeStatelessShare("s1_")).toBeNull();
    expect(decodeStatelessShare("invalid!")).toBeNull();
    expect(decodeStatelessShare("rp5gyfmn")).toBeNull();
  });
});

