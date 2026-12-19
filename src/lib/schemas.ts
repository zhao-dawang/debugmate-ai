import { z } from "zod";

export const MAX_IMAGES = 2;
export const MAX_DESCRIPTION_LENGTH = 2000;
export const MAX_BODY_BYTES = 4 * 1024 * 1024; // 4MB

export const IMAGE_DATA_URL_REGEX =
  /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export const HistoryTurnSchema = z.object({
  role: z.enum(["user", "assistant"]),
  summary: z.string().trim().min(1).max(1000),
});

export const ClarificationAnswerSchema = z.object({
  question: z.string().trim().min(1).max(300),
  answer: z.string().trim().min(1).max(500),
});

export const SpeedModeSchema = z.enum(["fast", "deep"]);
export type SpeedMode = z.infer<typeof SpeedModeSchema>;

export interface DiagnoseMeta {
  elapsedMs: number;
  speedMode: SpeedMode;
  promptTokens?: number;
  completionTokens?: number;
  reasoningTokens?: number;
  totalTokens?: number;
}

export const DiagnoseRequestSchema = z
  .object({
    description: z.string().max(MAX_DESCRIPTION_LENGTH).default(""),
    selectedTags: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
    tools: z.array(z.string().trim().min(1).max(60)).max(12).default([]),
    images: z
      .array(
        z
          .string()
          .regex(
            IMAGE_DATA_URL_REGEX,
            "图片格式不支持，仅允许 JPEG、PNG 或 WebP 图片",
          ),
      )
      .max(MAX_IMAGES, `单次最多上传 ${MAX_IMAGES} 张图片`)
      .default([]),
    history: z.array(HistoryTurnSchema).max(12).default([]),
    checkedSteps: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
    clarificationAnswers: z.array(ClarificationAnswerSchema).max(5).default([]),
    skipClarify: z.boolean().default(false),
    demoMode: z.boolean().default(false),
    speedMode: SpeedModeSchema.default("fast"),
    stream: z.boolean().default(false),
  })
  .refine((data) => data.description.trim().length > 0 || data.images.length > 0, {
    message: "请至少输入一段故障描述，或上传一张相关图片",
    path: ["description"],
  });

export type DiagnoseRequest = z.infer<typeof DiagnoseRequestSchema>;
export type HistoryTurn = z.infer<typeof HistoryTurnSchema>;
export type ClarificationAnswer = z.infer<typeof ClarificationAnswerSchema>;

export const ClarifyQuestionSchema = z.object({
  id: z.string().trim().min(1),
  question: z.string().trim().min(1),
  options: z.array(z.string().trim().min(1)).min(2).max(6),
});

export const ClarifyResponseSchema = z.object({
  mode: z.literal("clarify"),
  briefUnderstanding: z.string().trim().min(1),
  questions: z.array(ClarifyQuestionSchema).min(1).max(3),
});

export const ProbableCauseSchema = z.object({
  title: z.string().trim().min(1),
  likelihood: z.enum(["高", "中", "低"]),
  reason: z.string().trim().min(1),
});

export const TroubleshootStepSchema = z.object({
  id: z.string().trim().min(1),
  title: z.string().trim().min(1),
  instruction: z.string().trim().min(1),
  toolNeeded: z.string().trim().min(1),
  expectedNormal: z.string().trim().min(1),
  ifAbnormal: z.string().trim().min(1),
});

export const StepObservationSchema = z.object({
  stepId: z.string().trim().min(1),
  outcome: z.enum(["normal", "abnormal"]),
});
export type StepObservation = z.infer<typeof StepObservationSchema>;

export const DiagnoseResponseSchema = z.object({
  mode: z.literal("diagnose"),
  summary: z.string().trim().min(1),
  safetyAlerts: z.array(z.string().trim().min(1)).min(1),
  probableCauses: z.array(ProbableCauseSchema).min(1).max(6),
  steps: z.array(TroubleshootStepSchema).min(1).max(8),
  nextPromptHint: z.string().trim().min(1),
});

export const AiResultSchema = z.discriminatedUnion("mode", [
  ClarifyResponseSchema,
  DiagnoseResponseSchema,
]);

export type ClarifyQuestion = z.infer<typeof ClarifyQuestionSchema>;
export type ClarifyResponse = z.infer<typeof ClarifyResponseSchema>;
export type ProbableCause = z.infer<typeof ProbableCauseSchema>;
export type TroubleshootStep = z.infer<typeof TroubleshootStepSchema>;
export type DiagnoseResponse = z.infer<typeof DiagnoseResponseSchema>;
export type AiResult = z.infer<typeof AiResultSchema>;

/**
 * 经验本单条记录结构：严格只存文字与结构化结论，绝不将 Base64 原图存入 localStorage。
 */
export const LogbookEntrySchema = z.object({
  id: z.string().trim().min(1),
  createdAt: z.string().trim().min(1),
  title: z.string().trim().min(1).max(200),
  faultInput: z.object({
    description: z.string(),
    selectedTags: z.array(z.string()).default([]),
  }),
  diagnosis: DiagnoseResponseSchema,
  observations: z.array(StepObservationSchema).max(8).optional(),
  resolutionNote: z.string().max(2000).default(""),
  hadImages: z.boolean().default(false),
});

export type LogbookEntry = z.infer<typeof LogbookEntrySchema>;
