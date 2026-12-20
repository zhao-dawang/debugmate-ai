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
export const FAST_MAX_TOKENS = 1200;
export const DEEP_MAX_TOKENS = 2048;

export interface AiConfig {
  apiKey: string;
  baseURL: string;
  model: string;
  timeoutMs?: number;
}

export interface AiUsage {
  promptTokens?: number;
  completionTokens?: number;
  reasoningTokens?: number;
  totalTokens?: number;
}

export interface CompletionParams {
  model: string;
  messages: ChatCompletionMessageParam[];
  response_format: { type: "json_object" };
  max_tokens: number;
  temperature: number;
  thinking?: { type: "disabled" | "enabled" };
  reasoning_effort?: "low" | "medium" | "high";
}

export type CompletionFn = (
  params: CompletionParams,
  options?: { signal?: AbortSignal },
) => Promise<string>;

export interface StreamChunk {
  reasoningDelta?: string;
  contentDelta?: string;
  usage?: AiUsage;
}

export type StreamFactoryFn = (
  params: CompletionParams,
  options?: { signal?: AbortSignal },
) => AsyncIterable<StreamChunk>;

export interface StreamCallbacks {
  onThinkingDelta?: (delta: string) => void;
  onContentDelta?: (delta: string) => void;
}

export interface StreamDiagnoseOutput {
  result: AiResult;
  usage?: AiUsage;
}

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
    baseURL:
      (env.AI_BASE_URL ?? DEFAULT_AI_BASE_URL).trim() || DEFAULT_AI_BASE_URL,
    model: (env.AI_MODEL ?? DEFAULT_AI_MODEL).trim() || DEFAULT_AI_MODEL,
    timeoutMs: DEFAULT_AI_TIMEOUT_MS,
  };
}

export function isDeepSeekProvider(config: AiConfig): boolean {
  return (
    config.baseURL.toLowerCase().includes("deepseek.com") ||
    config.model.toLowerCase().startsWith("deepseek")
  );
}

/**
 * 构建大模型请求体：
 * - DeepSeek 默认极速模式（fast）显式关闭高耗时隐藏思考（thinking: disabled）并限制 1200 tokens，
 *   可将端到端响应从 ~15s 压降至 ~2-3s 并节省约 70% Token 成本；
 * - 深度模式（deep）启用低档位思考（reasoning_effort: low）与 2048 tokens；
 * - 切换到智谱/百炼等第三方兼容厂商时不附加 DeepSeek 专属字段，避免未知字段报错。
 */
export function buildCompletionBody(
  config: AiConfig,
  req: Pick<DiagnoseRequest, "speedMode">,
  messages: ChatCompletionMessageParam[],
): CompletionParams {
  const isDeep = req.speedMode === "deep";
  const body: CompletionParams = {
    model: config.model,
    messages,
    response_format: { type: "json_object" },
    max_tokens: isDeep ? DEEP_MAX_TOKENS : FAST_MAX_TOKENS,
    temperature: 0.25,
  };

  if (isDeepSeekProvider(config)) {
    if (isDeep) {
      body.thinking = { type: "enabled" };
      body.reasoning_effort = "low";
    } else {
      body.thinking = { type: "disabled" };
    }
  }

  return body;
}

const PLACEHOLDER_KEY_REGEX = /^your_.*_key_here$/i;

export function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  try {
    JSON.parse(trimmed);
    return trimmed;
  } catch {
    // 非纯 JSON，再尝试剥离外层 markdown code fence
  }
  const outerFence = trimmed.match(/^```(?:json)?\s*\r?\n?([\s\S]*?)\r?\n?```$/i);
  if (outerFence) {
    return outerFence[1].trim();
  }
  const embeddedFence = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (embeddedFence) {
    return embeddedFence[1].trim();
  }
  return trimmed;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  throw new AiServiceError({
    status: 499,
    code: "CLIENT_ABORTED",
    userMessage: "请求已取消。",
    internalMessage: "Client aborted request",
  });
}

function classifyUpstreamError(err: unknown): AiServiceError {
  if (err instanceof AiServiceError) {
    return err;
  }

  const record =
    typeof err === "object" && err !== null
      ? (err as {
          status?: number;
          code?: string;
          name?: string;
          message?: string;
        })
      : {};
  const status = record.status;
  const name = record.name ?? "";
  const message = record.message ?? "";

  if (status === 401 || record.code === "invalid_api_key") {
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
        "请求大模型超时（图片较大或网络波动），建议切换“极速模式”重试，或先体验“离线演示模式”。",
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

function assertValidApiKey(config: AiConfig) {
  if (!config.apiKey || PLACEHOLDER_KEY_REGEX.test(config.apiKey)) {
    throw new AiServiceError({
      status: 503,
      code: "AI_KEY_MISSING",
      userMessage:
        "尚未配置大模型 API Key：请在本地 .env.local 或云端平台环境变量中填入 AI_API_KEY；你也可以先打开右上角“离线演示模式”免 Key 体验！",
    });
  }
}

function makeDefaultCompletionFn(config: AiConfig): CompletionFn {
  const client = new OpenAI(buildOpenAiClientOptions(config));

  return async (
    params: CompletionParams,
    options?: { signal?: AbortSignal },
  ): Promise<string> => {
    const completion = await client.chat.completions.create(
      params as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
      options?.signal ? { signal: options.signal } : undefined,
    );
    return completion.choices[0]?.message?.content ?? "";
  };
}

function makeDefaultStreamFactory(config: AiConfig): StreamFactoryFn {
  const client = new OpenAI(buildOpenAiClientOptions(config));

  return async function* (
    params: CompletionParams,
    options?: { signal?: AbortSignal },
  ): AsyncIterable<StreamChunk> {
    const stream = await client.chat.completions.create(
      {
        ...(params as unknown as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming),
        stream: true,
        stream_options: { include_usage: true },
      },
      options?.signal ? { signal: options.signal } : undefined,
    );

    for await (const chunk of stream) {
      if (options?.signal?.aborted) {
        stream.controller?.abort();
        return;
      }
      const delta = chunk.choices[0]?.delta as
        | { content?: string | null; reasoning_content?: string | null }
        | undefined;
      const reasoningDelta = delta?.reasoning_content ?? undefined;
      const contentDelta = delta?.content ?? undefined;
      const rawUsage = chunk.usage as
        | {
            prompt_tokens?: number;
            completion_tokens?: number;
            total_tokens?: number;
            completion_tokens_details?: { reasoning_tokens?: number };
          }
        | undefined;

      const usage: AiUsage | undefined = rawUsage
        ? {
            promptTokens: rawUsage.prompt_tokens,
            completionTokens: rawUsage.completion_tokens,
            reasoningTokens: rawUsage.completion_tokens_details?.reasoning_tokens,
            totalTokens: rawUsage.total_tokens,
          }
        : undefined;

      if (reasoningDelta || contentDelta || usage) {
        yield { reasoningDelta, contentDelta, usage };
      }
    }
  };
}

function buildRepairMessages(
  baseMessages: ChatCompletionMessageParam[],
  firstRaw: string,
  reason: string,
): ChatCompletionMessageParam[] {
  return [
    ...baseMessages,
    { role: "assistant", content: firstRaw.slice(0, 1200) || "{}" },
    {
      role: "user",
      content: `你刚才的回复未通过格式校验：${reason}\n请严格按系统要求的 JSON 字段重新输出一个完整、合法的 JSON 对象，不要包含任何多余文字。`,
    },
  ];
}

export async function diagnoseWithAi(
  req: DiagnoseRequest,
  deps?: {
    config?: AiConfig;
    createCompletion?: CompletionFn;
    signal?: AbortSignal;
  },
): Promise<AiResult> {
  const signal = deps?.signal;
  throwIfAborted(signal);
  const config = deps?.config ?? loadAiConfig();
  assertValidApiKey(config);

  const createCompletion =
    deps?.createCompletion ?? makeDefaultCompletionFn(config);
  const allowClarify = canAllowClarify(req);
  const baseMessages: ChatCompletionMessageParam[] = [
    { role: "system", content: buildSystemPrompt(req) },
    { role: "user", content: buildUserMessageContent(req) },
  ];

  const callModel = async (
    messages: ChatCompletionMessageParam[],
  ): Promise<string> => {
    throwIfAborted(signal);
    try {
      return await createCompletion(
        buildCompletionBody(config, req, messages),
        signal ? { signal } : undefined,
      );
    } catch (err) {
      throwIfAborted(signal);
      throw classifyUpstreamError(err);
    }
  };

  const firstRaw = await callModel(baseMessages);
  throwIfAborted(signal);
  const firstCheck = validateModelOutput(firstRaw, allowClarify);
  if (firstCheck.ok) {
    return firstCheck.data;
  }

  throwIfAborted(signal);
  const secondRaw = await callModel(
    buildRepairMessages(baseMessages, firstRaw, firstCheck.reason),
  );
  throwIfAborted(signal);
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

export async function diagnoseWithAiStream(
  req: DiagnoseRequest,
  callbacks: StreamCallbacks,
  deps?: {
    config?: AiConfig;
    createStream?: StreamFactoryFn;
    createCompletion?: CompletionFn;
    signal?: AbortSignal;
  },
): Promise<StreamDiagnoseOutput> {
  const signal = deps?.signal;
  throwIfAborted(signal);
  const config = deps?.config ?? loadAiConfig();
  assertValidApiKey(config);

  const createStream = deps?.createStream ?? makeDefaultStreamFactory(config);
  const allowClarify = canAllowClarify(req);
  const baseMessages: ChatCompletionMessageParam[] = [
    { role: "system", content: buildSystemPrompt(req) },
    { role: "user", content: buildUserMessageContent(req) },
  ];

  let rawContent = "";
  let latestUsage: AiUsage | undefined;

  try {
    const stream = createStream(
      buildCompletionBody(config, req, baseMessages),
      signal ? { signal } : undefined,
    );
    for await (const chunk of stream) {
      throwIfAborted(signal);
      if (chunk.reasoningDelta) {
        callbacks.onThinkingDelta?.(chunk.reasoningDelta);
      }
      if (chunk.contentDelta) {
        rawContent += chunk.contentDelta;
        callbacks.onContentDelta?.(chunk.contentDelta);
      }
      if (chunk.usage) {
        latestUsage = chunk.usage;
      }
    }
  } catch (err) {
    throwIfAborted(signal);
    throw classifyUpstreamError(err);
  }

  throwIfAborted(signal);
  const firstCheck = validateModelOutput(rawContent, allowClarify);
  if (firstCheck.ok) {
    return { result: firstCheck.data, usage: latestUsage };
  }

  // 流式首轮若偶发格式残缺或违规反问，自动做 1 次快速纠错补救（客户端已中止时跳过）
  throwIfAborted(signal);
  const createCompletion =
    deps?.createCompletion ?? makeDefaultCompletionFn(config);
  let repairedRaw: string;
  try {
    repairedRaw = await createCompletion(
      buildCompletionBody(
        config,
        { speedMode: "fast" },
        buildRepairMessages(baseMessages, rawContent, firstCheck.reason),
      ),
      signal ? { signal } : undefined,
    );
  } catch (err) {
    throwIfAborted(signal);
    throw classifyUpstreamError(err);
  }

  throwIfAborted(signal);
  const secondCheck = validateModelOutput(repairedRaw, allowClarify);
  if (secondCheck.ok) {
    return { result: secondCheck.data, usage: latestUsage };
  }

  throw new AiServiceError({
    status: 502,
    code: "AI_INVALID_RESPONSE",
    userMessage:
      "AI 本次返回的数据格式有误（已自动重试 1 次），请稍后再点一次诊断，或切换“离线演示模式”查看示例。",
    internalMessage: secondCheck.reason,
  });
}
