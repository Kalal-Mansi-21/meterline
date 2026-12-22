import { z } from "zod";
import { ROUTING_SHARE_TOLERANCE } from "@/lib/cost-engine";
import {
  MODEL_MAP,
  MODELS,
  type ModelPricing,
  type ProviderId,
} from "@/lib/models";

export const PROVIDER_IDS = [
  "openai",
  "anthropic",
  "google",
  "mistral",
  "deepseek",
  "open_weight",
] as const satisfies readonly ProviderId[];

export const MODEL_IDS = MODELS.map((model) => model.id) as [
  string,
  ...string[],
];

export const ProviderIdSchema = z.enum(PROVIDER_IDS);

export const ModelIdSchema = z.enum(MODEL_IDS);

export const RoutingSplitEntrySchema = z.object({
  modelId: ModelIdSchema,
  share: z.number().finite().min(0).max(1),
});

export const WorkloadLineSchema = z
  .object({
    id: z.string().trim().min(1, "Workload id is required"),
    name: z.string().trim().min(1, "Workload name is required"),
    providerId: ProviderIdSchema.optional(),
    modelId: ModelIdSchema,
    monthlyInputTokens: z
      .number()
      .finite()
      .min(0, "monthlyInputTokens must be non-negative"),
    monthlyOutputTokens: z
      .number()
      .finite()
      .min(0, "monthlyOutputTokens must be non-negative"),
    cacheHitRate: z
      .number()
      .finite()
      .min(0, "cacheHitRate must be between 0 and 1")
      .max(1, "cacheHitRate must be between 0 and 1"),
    batchEligibleRate: z
      .number()
      .finite()
      .min(0, "batchEligibleRate must be between 0 and 1")
      .max(1, "batchEligibleRate must be between 0 and 1"),
    cacheWriteRate: z.number().finite().min(0).max(1).optional(),
    routingSplit: z.array(RoutingSplitEntrySchema).min(1).optional(),
  })
  .superRefine((line, ctx) => {
    const model: ModelPricing | undefined = MODEL_MAP.get(line.modelId);
    if (!model) {
      ctx.addIssue({
        code: "custom",
        path: ["modelId"],
        message: `Unknown modelId "${line.modelId}"`,
      });
    } else if (line.providerId && line.providerId !== model.provider) {
      ctx.addIssue({
        code: "custom",
        path: ["providerId"],
        message: `providerId "${line.providerId}" does not match model "${line.modelId}" (provider "${model.provider}")`,
      });
    }

    if (
      line.cacheWriteRate !== undefined &&
      line.cacheHitRate + line.cacheWriteRate > 1 + ROUTING_SHARE_TOLERANCE
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["cacheWriteRate"],
        message: `cacheHitRate (${line.cacheHitRate}) + cacheWriteRate (${line.cacheWriteRate}) cannot exceed 1.0`,
      });
    }

    if (line.routingSplit !== undefined) {
      const shareSum = line.routingSplit.reduce(
        (acc, entry) => acc + entry.share,
        0,
      );
      if (Math.abs(shareSum - 1.0) > ROUTING_SHARE_TOLERANCE) {
        ctx.addIssue({
          code: "custom",
          path: ["routingSplit"],
          message: `routingSplit shares must sum to 1.0 (±${ROUTING_SHARE_TOLERANCE}), received ${shareSum}`,
        });
      }
    }
  });

export const IntakeRequestSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(1, "Please enter a plain-English workload description.")
    .max(4000, "Workload description is too long (max 4,000 characters)."),
});

export const IntakeResponseSchema = z.object({
  lines: z
    .array(WorkloadLineSchema)
    .min(1, "At least one workload line must be extracted."),
  assumptions: z.array(z.string().trim().min(1)).optional(),
});

export type ValidatedWorkloadLine = z.infer<typeof WorkloadLineSchema>;
export type IntakeResponse = z.infer<typeof IntakeResponseSchema>;

export const LeadCaptureSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Please enter a valid email address.")
    .max(254, "Email address is too long."),
  company: z.string().trim().max(120).optional(),
  lines: z
    .array(WorkloadLineSchema)
    .min(1, "At least one workload line is required.")
    .max(25, "Maximum 25 workload lines per report."),
  shareId: z.string().trim().min(4).max(4096).optional(),
});

export const ShareSnapshotSchema = z.object({
  lines: z
    .array(WorkloadLineSchema)
    .min(1, "At least one workload line is required.")
    .max(25, "Maximum 25 workload lines per share."),
  title: z.string().trim().max(120).optional(),
});

export type LeadCaptureInput = z.infer<typeof LeadCaptureSchema>;
export type ShareSnapshotInput = z.infer<typeof ShareSnapshotSchema>;

export interface IntakeApiSuccess extends IntakeResponse {
  fallback: false;
  providerUsed: "gemini" | "openai" | "custom";
}

export interface IntakeApiFallback {
  fallback: true;
  error: string;
}

export type IntakeApiResult = IntakeApiSuccess | IntakeApiFallback;

