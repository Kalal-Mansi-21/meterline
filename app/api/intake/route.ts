import { NextResponse } from "next/server";
import { buildIntakeSystemPrompt } from "@/lib/intake-prompt";
import { enforceRouteLimits } from "@/lib/rate-limit";
import {
  IntakeRequestSchema,
  IntakeResponseSchema,
  MODEL_IDS,
  PROVIDER_IDS,
  type IntakeApiFallback,
  type IntakeApiSuccess,
} from "@/lib/schema";

const UPSTREAM_TIMEOUT_MS = 20_000;
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);
const RETRY_DELAY_MS = 1_500;

class UpstreamHttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "UpstreamHttpError";
    this.status = status;
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Cleans up harmless LLM JSON quirks (such as returning `routingSplit: []` or
 * `null` when no split applies, or blank assumption strings) before strict Zod
 * validation runs. Invalid non-empty splits and bad numbers remain untouched so
 * Zod still rejects them cleanly.
 */
function normalizeRawIntakePayload(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return raw;
  }
  const obj = raw as Record<string, unknown>;
  const normalized: Record<string, unknown> = { ...obj };

  if (Array.isArray(obj.lines)) {
    normalized.lines = obj.lines.map((item) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return item;
      }
      const line = { ...(item as Record<string, unknown>) };
      if (
        line.routingSplit === null ||
        (Array.isArray(line.routingSplit) && line.routingSplit.length === 0)
      ) {
        delete line.routingSplit;
      }
      if (line.cacheWriteRate === null) {
        delete line.cacheWriteRate;
      }
      return line;
    });
  }

  if (obj.assumptions === null) {
    delete normalized.assumptions;
  } else if (Array.isArray(obj.assumptions)) {
    const cleaned = obj.assumptions.filter(
      (entry): entry is string =>
        typeof entry === "string" && entry.trim().length > 0,
    );
    if (cleaned.length > 0) {
      normalized.assumptions = cleaned;
    } else {
      delete normalized.assumptions;
    }
  }

  return normalized;
}

type ConfiguredProvider =
  | { kind: "gemini"; apiKey: string; model: string }
  | { kind: "openai"; apiKey: string; model: string; endpoint: string }
  | { kind: "custom"; apiKey: string; model: string; endpoint: string };

function resolveProviderConfig(): ConfiguredProvider | null {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    return {
      kind: "gemini",
      apiKey: geminiKey,
      model: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite",
    };
  }

  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    return {
      kind: "openai",
      apiKey: openaiKey,
      model: process.env.OPENAI_MODEL?.trim() || "gpt-4.1-mini",
      endpoint: "https://api.openai.com/v1/chat/completions",
    };
  }

  const genericKey = process.env.LLM_API_KEY?.trim();
  if (genericKey) {
    return {
      kind: "custom",
      apiKey: genericKey,
      model: process.env.LLM_MODEL?.trim() || "gpt-4.1-mini",
      endpoint:
        process.env.LLM_BASE_URL?.trim() ||
        "https://api.openai.com/v1/chat/completions",
    };
  }

  return null;
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

async function callGemini(
  config: Extract<ConfiguredProvider, { kind: "gemini" }>,
  systemPrompt: string,
  userPrompt: string,
): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    config.model,
  )}:generateContent`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": config.apiKey,
    },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            lines: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  id: { type: "STRING" },
                  name: { type: "STRING" },
                  providerId: { type: "STRING", enum: [...PROVIDER_IDS] },
                  modelId: { type: "STRING", enum: [...MODEL_IDS] },
                  monthlyInputTokens: { type: "NUMBER" },
                  monthlyOutputTokens: { type: "NUMBER" },
                  cacheHitRate: { type: "NUMBER" },
                  batchEligibleRate: { type: "NUMBER" },
                  routingSplit: {
                    type: "ARRAY",
                    items: {
                      type: "OBJECT",
                      properties: {
                        modelId: { type: "STRING", enum: [...MODEL_IDS] },
                        share: { type: "NUMBER" },
                      },
                      required: ["modelId", "share"],
                    },
                  },
                },
                required: [
                  "id",
                  "name",
                  "providerId",
                  "modelId",
                  "monthlyInputTokens",
                  "monthlyOutputTokens",
                  "cacheHitRate",
                  "batchEligibleRate",
                ],
              },
            },
            assumptions: {
              type: "ARRAY",
              items: { type: "STRING" },
            },
          },
          required: ["lines"],
        },
      },
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new UpstreamHttpError(
      response.status,
      `Gemini API (${config.model}) responded with status ${response.status}${
        detail ? `: ${detail.slice(0, 300)}` : ""
      }`,
    );
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string; thought?: boolean }>;
      };
    }>;
  };
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  const text =
    parts.find((part) => !part.thought && typeof part.text === "string")
      ?.text ?? parts[0]?.text;
  if (!text) {
    throw new Error("Gemini API returned an empty response");
  }
  return text;
}

async function callOpenAiCompatible(
  config: Extract<ConfiguredProvider, { kind: "openai" | "custom" }>,
  systemPrompt: string,
  userPrompt: string,
): Promise<string> {
  const response = await fetch(config.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey}`,
    },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    body: JSON.stringify({
      model: config.model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new UpstreamHttpError(
      response.status,
      `LLM API (${config.model}) responded with status ${response.status}${
        detail ? `: ${detail.slice(0, 300)}` : ""
      }`,
    );
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error("LLM API returned an empty response");
  }
  return text;
}

function fallbackResponse(error: string, status: 200 | 422 = 200) {
  const body: IntakeApiFallback = { fallback: true, error };
  return NextResponse.json(body, { status });
}

export async function POST(request: Request) {
  const rateLimit = enforceRouteLimits(request, {
    routeName: "intake",
    perIp: { limit: 20, windowMs: 60_000 },
    globalCap: { limit: 300, windowMs: 3_600_000 },
  });
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        fallback: true,
        error:
          rateLimit.reason === "global_request_cap"
            ? "AI intake is temporarily busy right now. Use the manual workload form below—all cost math runs locally with no limits."
            : `Too many AI parse requests. Please wait ${rateLimit.retryAfterSeconds}s or enter your workload manually below.`,
      } satisfies IntakeApiFallback,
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
    return fallbackResponse(
      "Invalid JSON payload. You can enter your workload manually below.",
      422,
    );
  }

  const parsedRequest = IntakeRequestSchema.safeParse(rawBody);
  if (!parsedRequest.success) {
    const firstError =
      parsedRequest.error.issues[0]?.message ??
      "Please enter a workload description.";
    return fallbackResponse(firstError, 422);
  }

  const provider = resolveProviderConfig();
  if (!provider) {
    return fallbackResponse(
      "AI intake is currently offline (no GEMINI_API_KEY, OPENAI_API_KEY, or LLM_API_KEY configured). Use the manual workload rows below for instant deterministic calculations.",
      200,
    );
  }

  const systemPrompt = buildIntakeSystemPrompt();

  const invokeUpstream = () =>
    provider.kind === "gemini"
      ? callGemini(provider, systemPrompt, parsedRequest.data.prompt)
      : callOpenAiCompatible(provider, systemPrompt, parsedRequest.data.prompt);

  let rawModelText: string;
  try {
    try {
      rawModelText = await invokeUpstream();
    } catch (firstError) {
      if (
        firstError instanceof UpstreamHttpError &&
        RETRYABLE_STATUSES.has(firstError.status)
      ) {
        await delay(RETRY_DELAY_MS);
        rawModelText = await invokeUpstream();
      } else {
        throw firstError;
      }
    }
  } catch (error) {
    console.error(
      "[/api/intake] Upstream LLM call failed:",
      error instanceof Error ? error.message : String(error),
    );
    if (error instanceof UpstreamHttpError && error.status === 429) {
      return fallbackResponse(
        "The AI parser hit a temporary rate limit (HTTP 429). Wait a few seconds and click Parse Workload again, or enter rows directly below.",
        200,
      );
    }
    return fallbackResponse(
      "We couldn't reach the AI parser right now. Your workload data is safe—please enter or adjust rows directly in the manual form below.",
      200,
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(stripJsonCodeFences(rawModelText));
  } catch {
    console.error(
      "[/api/intake] Non-JSON model response:",
      rawModelText.slice(0, 400),
    );
    return fallbackResponse(
      "The AI parser returned an unreadable format. Please enter your workload details in the manual form below.",
      422,
    );
  }

  const normalizedJson = normalizeRawIntakePayload(parsedJson);
  const validated = IntakeResponseSchema.safeParse(normalizedJson);
  if (!validated.success) {
    console.error(
      "[/api/intake] Schema validation failed:",
      JSON.stringify(validated.error.issues),
      JSON.stringify(normalizedJson).slice(0, 500),
    );
    return fallbackResponse(
      "The parsed workload didn't match our catalog or numeric bounds. Please adjust or enter your workload manually below.",
      422,
    );
  }

  const successBody: IntakeApiSuccess = {
    fallback: false,
    providerUsed: provider.kind,
    lines: validated.data.lines,
    ...(validated.data.assumptions?.length
      ? { assumptions: validated.data.assumptions }
      : {}),
  };

  return NextResponse.json(successBody, { status: 200 });
}

