import { NextResponse } from "next/server";
import {
  AiServiceError,
  diagnoseWithAi,
  diagnoseWithAiStream,
  type StreamCallbacks,
  type StreamDiagnoseOutput,
} from "./ai-client";
import { getDemoResponse } from "./presets";
import { createRateLimiter, type RateLimiter } from "./rate-limit";
import {
  DiagnoseRequestSchema,
  MAX_BODY_BYTES,
  type AiResult,
  type DiagnoseMeta,
  type DiagnoseRequest,
} from "./schemas";
import { extractPartialDiagnosisPreview } from "./stream-preview";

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

function formatSseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export interface DiagnoseHandlerDeps {
  diagnoseFn?: (req: DiagnoseRequest) => Promise<AiResult>;
  diagnoseStreamFn?: (
    req: DiagnoseRequest,
    callbacks: StreamCallbacks,
  ) => Promise<StreamDiagnoseOutput>;
  rateLimiter?: RateLimiter;
}

export function createDiagnoseHandler(deps?: DiagnoseHandlerDeps) {
  const diagnoseFn = deps?.diagnoseFn ?? diagnoseWithAi;
  const diagnoseStreamFn = deps?.diagnoseStreamFn ?? diagnoseWithAiStream;
  const rateLimiter =
    deps?.rateLimiter ??
    createRateLimiter({
      maxRequests: parseRateLimitFromEnv(),
      windowMs: ONE_HOUR_MS,
    });

  return async function handleDiagnose(request: Request): Promise<Response> {
    const startMs = Date.now();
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

    // 离线演示模式不消耗真实 API 额度、不受在线限流拦截，瞬间返回
    if (input.demoMode) {
      const demo = getDemoResponse(input);
      const meta: DiagnoseMeta = {
        elapsedMs: Math.max(1, Date.now() - startMs),
        speedMode: input.speedMode,
      };
      return NextResponse.json({ ...demo, meta }, {
        headers: { "Cache-Control": "no-store" },
      });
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

    // SSE 流式诊断模式：边推理/边生成边实时推送进度与安全提醒预览
    if (input.stream) {
      const encoder = new TextEncoder();
      let closed = false;
      const readable = new ReadableStream<Uint8Array>({
        async start(controller) {
          const send = (event: string, data: unknown) => {
            if (closed) return;
            try {
              controller.enqueue(encoder.encode(formatSseEvent(event, data)));
            } catch {
              closed = true;
            }
          };

          try {
            send("status", {
              stage: "connecting",
              label:
                input.speedMode === "deep"
                  ? "已连接大模型，正在进入深度推理…"
                  : "已开启极速模式，正在直出排查清单…",
            });

            let accumulated = "";
            let enteredThinking = false;
            let enteredGenerating = false;
            let lastSentChars = 0;
            let lastSummary: string | undefined;
            let lastSafety: string | undefined;

            const streamOut = await diagnoseStreamFn(input, {
              onThinkingDelta: (delta) => {
                if (!enteredThinking) {
                  enteredThinking = true;
                  send("status", {
                    stage: "thinking",
                    label: "AI 老师傅正在深度推演故障链路…",
                  });
                }
                send("thinking", { delta });
              },
              onContentDelta: (delta) => {
                if (!enteredGenerating) {
                  enteredGenerating = true;
                  send("status", {
                    stage: "generating",
                    label: "正在生成结构化安全提醒与排查步骤…",
                  });
                }
                accumulated += delta;
                const preview = extractPartialDiagnosisPreview(accumulated);
                const previewChanged =
                  (preview.summary && preview.summary !== lastSummary) ||
                  (preview.safetyAlert && preview.safetyAlert !== lastSafety);
                if (previewChanged || accumulated.length - lastSentChars >= 60) {
                  lastSentChars = accumulated.length;
                  lastSummary = preview.summary ?? lastSummary;
                  lastSafety = preview.safetyAlert ?? lastSafety;
                  send("progress", {
                    chars: accumulated.length,
                    summary: lastSummary,
                    safetyAlert: lastSafety,
                  });
                }
              },
            });

            const meta: DiagnoseMeta = {
              elapsedMs: Math.max(1, Date.now() - startMs),
              speedMode: input.speedMode,
              ...streamOut.usage,
            };
            send("result", { ...streamOut.result, isDemo: false, meta });
          } catch (err) {
            if (err instanceof AiServiceError) {
              send("error", {
                error: err.userMessage,
                code: err.code,
                status: err.status,
              });
            } else {
              send("error", {
                error:
                  "服务器内部处理流式诊断时出现意外错误，请稍后重试或切换“离线演示模式”。",
                code: "INTERNAL_ERROR",
                status: 500,
              });
            }
          } finally {
            if (!closed) {
              closed = true;
              try {
                controller.close();
              } catch {
                // 客户端提前断开连接时忽略重复关闭
              }
            }
          }
        },
        cancel() {
          closed = true;
        },
      });

      return new Response(readable, {
        status: 200,
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-store, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
          "X-RateLimit-Remaining": String(limitResult.remaining),
        },
      });
    }

    try {
      const result = await diagnoseFn(input);
      const meta: DiagnoseMeta = {
        elapsedMs: Math.max(1, Date.now() - startMs),
        speedMode: input.speedMode,
      };
      return NextResponse.json(
        { ...result, isDemo: false, meta },
        {
          status: 200,
          headers: {
            "Cache-Control": "no-store",
            "X-RateLimit-Remaining": String(limitResult.remaining),
          },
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
          error:
            "服务器内部处理诊断时出现意外错误，请稍后重试或切换“离线演示模式”。",
          code: "INTERNAL_ERROR",
        },
        { status: 500 },
      );
    }
  };
}
