import { NextResponse } from "next/server";
import { AiServiceError, diagnoseWithAi } from "./ai-client";
import { getDemoResponse } from "./presets";
import { createRateLimiter, type RateLimiter } from "./rate-limit";
import {
  DiagnoseRequestSchema,
  MAX_BODY_BYTES,
  type AiResult,
  type DiagnoseRequest,
} from "./schemas";

const DEFAULT_MAX_PER_HOUR = 20;
const ONE_HOUR_MS = 60 * 60 * 1000;

function parseRateLimitFromEnv(): number {
  const raw = Number(process.env.RATE_LIMIT_MAX_PER_HOUR);
  if (Number.isFinite(raw) && raw >= 1) {
    return Math.floor(raw);
  }
  return DEFAULT_MAX_PER_HOUR;
}

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const firstHop = forwarded.split(",")[0]?.trim();
    if (firstHop) return firstHop;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp || "local";
}

export interface DiagnoseHandlerDeps {
  diagnoseFn?: (req: DiagnoseRequest) => Promise<AiResult>;
  rateLimiter?: RateLimiter;
}

export function createDiagnoseHandler(deps?: DiagnoseHandlerDeps) {
  const diagnoseFn = deps?.diagnoseFn ?? diagnoseWithAi;
  const rateLimiter =
    deps?.rateLimiter ??
    createRateLimiter({
      maxRequests: parseRateLimitFromEnv(),
      windowMs: ONE_HOUR_MS,
    });

  return async function handleDiagnose(request: Request): Promise<NextResponse> {
    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader) {
      const declaredBytes = Number(contentLengthHeader);
      if (Number.isFinite(declaredBytes) && declaredBytes > MAX_BODY_BYTES) {
        return NextResponse.json(
          {
            error: "上传内容总大小超过 4MB 限制，请减少图片数量或压缩后再试。",
            code: "PAYLOAD_TOO_LARGE",
          },
          { status: 413 },
        );
      }
    }

    let rawBody: string;
    try {
      rawBody = await request.text();
    } catch {
      return NextResponse.json(
        { error: "读取请求内容失败，请重试。", code: "BAD_REQUEST" },
        { status: 400 },
      );
    }

    if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
      return NextResponse.json(
        {
          error: "上传内容总大小超过 4MB 限制，请减少图片数量或压缩后再试。",
          code: "PAYLOAD_TOO_LARGE",
        },
        { status: 413 },
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { error: "请求数据不是有效的 JSON 格式。", code: "INVALID_JSON" },
        { status: 400 },
      );
    }

    const validated = DiagnoseRequestSchema.safeParse(parsedJson);
    if (!validated.success) {
      const firstIssue = validated.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message || "输入参数不合法，请检查后重试。",
          code: "VALIDATION_ERROR",
        },
        { status: 400 },
      );
    }

    const input = validated.data;

    // 离线演示模式不消耗真实 API 额度、不受在线限流拦截，便于访客与面试官随时试玩
    if (input.demoMode) {
      return NextResponse.json(getDemoResponse(input), { status: 200 });
    }

    const clientIp = getClientIp(request);
    const limitResult = rateLimiter.check(clientIp);
    if (!limitResult.allowed) {
      return NextResponse.json(
        {
          error: `当前访问次数已达每小时上限，请约 ${Math.ceil(limitResult.retryAfterSec / 60)} 分钟后再试；也可以先开启右上角“离线演示模式”免费体验！`,
          code: "RATE_LIMITED",
        },
        {
          status: 429,
          headers: { "Retry-After": String(limitResult.retryAfterSec) },
        },
      );
    }

    try {
      const result = await diagnoseFn(input);
      return NextResponse.json(
        { ...result, isDemo: false },
        {
          status: 200,
          headers: { "X-RateLimit-Remaining": String(limitResult.remaining) },
        },
      );
    } catch (err) {
      if (err instanceof AiServiceError) {
        return NextResponse.json(
          { error: err.userMessage, code: err.code },
          { status: err.status },
        );
      }
      return NextResponse.json(
        {
          error: "服务器内部处理诊断时出现意外错误，请稍后重试或切换“离线演示模式”。",
          code: "INTERNAL_ERROR",
        },
        { status: 500 },
      );
    }
  };
}
