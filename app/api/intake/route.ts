import { NextResponse } from "next/server";
import { buildIntakeSystemPrompt } from "@/lib/intake-prompt";
import {
  IntakeRequestSchema,
  IntakeResponseSchema,
  type IntakeApiFallback,
  type IntakeApiSuccess,
} from "@/lib/schema";

const UPSTREAM_TIMEOUT_MS = 20_000;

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
      model: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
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
  )}:generateContent?key=${encodeURIComponent(config.apiKey)}`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Gemini API responded with status ${response.status}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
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
    throw new Error(`LLM API responded with status ${response.status}`);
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

  let rawModelText: string;
  try {
    rawModelText =
      provider.kind === "gemini"
        ? await callGemini(provider, systemPrompt, parsedRequest.data.prompt)
        : await callOpenAiCompatible(
            provider,
            systemPrompt,
            parsedRequest.data.prompt,
          );
  } catch {
    return fallbackResponse(
      "We couldn't reach the AI parser right now. Your workload data is safe—please enter or adjust rows directly in the manual form below.",
      200,
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(stripJsonCodeFences(rawModelText));
  } catch {
    return fallbackResponse(
      "The AI parser returned an unreadable format. Please enter your workload details in the manual form below.",
      422,
    );
  }

  const validated = IntakeResponseSchema.safeParse(parsedJson);
  if (!validated.success) {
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
