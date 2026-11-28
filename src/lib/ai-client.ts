import OpenAI from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import {
  buildSystemPrompt,
  buildUserMessageContent,
  canAllowClarify,
} from "./prompt";
import { AiResultSchema, type AiResult, type DiagnoseRequest } from "./schemas";

export const DEFAULT_AI_BASE_URL = "https://api.deepseek.com";
export const DEFAULT_AI_MODEL = "deepseek-flash";
export const DEFAULT_AI_TIMEOUT_MS = 25_000;
export const DEFAULT_MAX_TOKENS = 2048;

export interface AiConfig {
  apiKey: string;
  baseURL: string;
  model: string;
  timeoutMs?: number;
}

export interface CompletionParams {
  model: string;
  messages: ChatCompletionMessageParam[];
  response_format: { type: "json_object" };
  max_tokens: number;
  temperature: number;
}

export type CompletionFn = (params: CompletionParams) => Promise<string>;

export class AiServiceError extends Error {
  readonly status: number;
  readonly code: string;
  readonly userMessage: string;

  constructor(opts: {
    status: number;
    code: string;
    userMessage: string;
    internalMessage?: string;
  }) {
    super(opts.internalMessage ?? opts.userMessage);
    this.name = "AiServiceError";
    this.status = opts.status;
    this.code = opts.code;
    this.userMessage = opts.userMessage;
  }
}

export function loadAiConfig(
  env: Record<string, string | undefined> = process.env,
): AiConfig {
  return {
    apiKey: (env.AI_API_KEY ?? "").trim(),
    baseURL: (env.AI_BASE_URL ?? DEFAULT_AI_BASE_URL).trim() || DEFAULT_AI_BASE_URL,
    model: (env.AI_MODEL ?? DEFAULT_AI_MODEL).trim() || DEFAULT_AI_MODEL,
    timeoutMs: DEFAULT_AI_TIMEOUT_MS,
  };
}

const PLACEHOLDER_KEY_REGEX = /^your_.*_key_here$/i;

export function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const embeddedFence = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (embeddedFence) {
    return embeddedFence[1].trim();
  }
  return trimmed;
}

function classifyUpstreamError(err: unknown): AiServiceError {
  if (err instanceof AiServiceError) {
    return err;
  }

  const record =
    typeof err === "object" && err !== null
      ? (err as { status?: number; code?: string; name?: string; message?: string })
      : {};
  const status = record.status;
  const name = record.name ?? "";
  const message = record.message ?? "";

  if (
    status === 401 ||
    record.code === "invalid_api_key"
  ) {
    return new AiServiceError({
      status: 401,
      code: "AI_AUTH_FAILED",
      userMessage:
        "大模型 API Key 无效或已过期，请检查本地 .env.local 或云端平台环境变量中的 AI_API_KEY（确认以 sk- 开头、不含多余前缀或空格）；也可先切换右上角“离线演示模式”体验。",
    });
  }

  if (status === 402) {
    return new AiServiceError({
      status: 402,
      code: "AI_INSUFFICIENT_BALANCE",
      userMessage:
        "当前大模型账号余额不足，请前往平台充值或切换到智谱/百炼免费额度模型；也可先切到“离线演示模式”体验。",
    });
  }

  if (status === 429) {
    return new AiServiceError({
      status: 429,
      code: "AI_RATE_LIMITED",
      userMessage:
        "大模型平台当前请求过于频繁，请稍等几秒重试，或先切换“离线演示模式”查看示例诊断。",
    });
  }

  if (
    name === "APIConnectionTimeoutError" ||
    record.code === "ETIMEDOUT" ||
    /timeout|timed out|abort/i.test(message)
  ) {
    return new AiServiceError({
      status: 504,
      code: "AI_TIMEOUT",
      userMessage:
        "请求大模型超时（图片较大或网络波动），请稍后重试，或切换“离线演示模式”体验完整流程。",
    });
  }

  return new AiServiceError({
    status: 502,
    code: "AI_UPSTREAM_ERROR",
    userMessage:
      "连接大模型服务暂时失败，请检查网络和 AI_BASE_URL/AI_MODEL 配置，或切换“离线演示模式”体验。",
  });
}

function validateModelOutput(
  raw: string,
  allowClarify: boolean,
): { ok: true; data: AiResult } | { ok: false; reason: string } {
  const cleaned = stripJsonFences(raw);
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(cleaned);
  } catch {
    return { ok: false, reason: "输出不是合法 JSON，请仅返回纯 JSON 对象。" };
  }

  const checked = AiResultSchema.safeParse(parsedJson);
  if (!checked.success) {
    const issueSummary = checked.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
      .join("; ");
    return {
      ok: false,
      reason: `JSON 字段不符合约束（${issueSummary}），请严格补全必填字段。`,
    };
  }

  if (!allowClarify && checked.data.mode === "clarify") {
    return {
      ok: false,
      reason:
        '当前轮次严禁返回 "mode": "clarify"，必须直接返回 "mode": "diagnose" 的完整排查卡片。',
    };
  }

  return { ok: true, data: checked.data };
}

export function buildOpenAiClientOptions(config: AiConfig) {
  return {
    apiKey: config.apiKey,
    baseURL: config.baseURL,
    timeout: config.timeoutMs ?? DEFAULT_AI_TIMEOUT_MS,
    // 禁用 SDK 内置指数退避重试，避免与我们的 JSON 纠错重试叠加超过云平台网关超时
    maxRetries: 0,
  };
}

function makeDefaultCompletionFn(config: AiConfig): CompletionFn {
  const client = new OpenAI(buildOpenAiClientOptions(config));

  return async (params: CompletionParams): Promise<string> => {
    const completion = await client.chat.completions.create({
      model: params.model,
      messages: params.messages,
      response_format: params.response_format,
      max_tokens: params.max_tokens,
      temperature: params.temperature,
    });
    return completion.choices[0]?.message?.content ?? "";
  };
}

export async function diagnoseWithAi(
  req: DiagnoseRequest,
  deps?: { config?: AiConfig; createCompletion?: CompletionFn },
): Promise<AiResult> {
  const config = deps?.config ?? loadAiConfig();

  if (
    !config.apiKey ||
    PLACEHOLDER_KEY_REGEX.test(config.apiKey)
  ) {
    throw new AiServiceError({
      status: 503,
      code: "AI_KEY_MISSING",
      userMessage:
        "尚未配置大模型 API Key：请在本地 .env.local 或云端平台环境变量中填入 AI_API_KEY；你也可以先打开右上角“离线演示模式”免 Key 体验！",
    });
  }

  const createCompletion = deps?.createCompletion ?? makeDefaultCompletionFn(config);
  const allowClarify = canAllowClarify(req);
  const systemPrompt = buildSystemPrompt(req);
  const userContent = buildUserMessageContent(req);

  const baseMessages: ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt },
    { role: "user", content: userContent },
  ];

  const callModel = async (messages: ChatCompletionMessageParam[]): Promise<string> => {
    try {
      return await createCompletion({
        model: config.model,
        messages,
        response_format: { type: "json_object" },
        max_tokens: DEFAULT_MAX_TOKENS,
        temperature: 0.3,
      });
    } catch (err) {
      throw classifyUpstreamError(err);
    }
  };

  // 第 1 次请求
  const firstRaw = await callModel(baseMessages);
  const firstCheck = validateModelOutput(firstRaw, allowClarify);
  if (firstCheck.ok) {
    return firstCheck.data;
  }

  // 偶发格式异常或违规返回 clarify 时，最多自动纠错重试 1 次
  const repairMessages: ChatCompletionMessageParam[] = [
    ...baseMessages,
    { role: "assistant", content: firstRaw.slice(0, 1200) || "{}" },
    {
      role: "user",
      content: `你刚才的回复未通过格式校验：${firstCheck.reason}\n请严格按系统要求的 JSON 字段重新输出一个完整、合法的 JSON 对象，不要包含任何多余文字。`,
    },
  ];

  const secondRaw = await callModel(repairMessages);
  const secondCheck = validateModelOutput(secondRaw, allowClarify);
  if (secondCheck.ok) {
    return secondCheck.data;
  }

  throw new AiServiceError({
    status: 502,
    code: "AI_INVALID_RESPONSE",
    userMessage:
      "AI 本次返回的数据格式有误（已自动重试 1 次），请稍后再点一次诊断，或切换“离线演示模式”查看示例。",
    internalMessage: secondCheck.reason,
  });
}
