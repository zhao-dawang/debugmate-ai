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
const MAX_IP_KEY_LENGTH = 64;

function parseRateLimitFromEnv(): number {
  const raw = Number(process.env.RATE_LIMIT_MAX_PER_HOUR);
  if (Number.isFinite(raw) && raw >= 1) {
    return Math.floor(raw);
  }
  return DEFAULT_MAX_PER_HOUR;
}

function normalizeClientIpKey(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.:_%-]/g, "");
  return cleaned ? cleaned.slice(0, MAX_IP_KEY_LENGTH) : "local";
}

export function getClientIp(request: Request, trustProxy = false): string {
  if (!trustProxy) {
    return "local";
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return normalizeClientIpKey(realIp);
  }
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const rightMostHop = hops[hops.length - 1];
    if (rightMostHop) {
      return normalizeClientIpKey(rightMostHop);
    }
  }
  return "local";
}

type BodyReadResult =
  | { ok: true; text: string }
  | { ok: false; reason: "too_large" | "read_error" };

async function readRequestBodyWithLimit(
  request: Request,
  maxBytes: number,
): Promise<BodyReadResult> {
  if (!request.body) {
    try {
      const text = await request.text();
      if (Buffer.byteLength(text, "utf8") > maxBytes) {
        return { ok: false, reason: "too_large" };
      }
      return { ok: true, text };
    } catch {
      return { ok: false, reason: "read_error" };
    }
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, reason: "too_large" };
      }
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => {});
    return { ok: false, reason: "read_error" };
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore if stream already released
    }
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder("utf-8").decode(merged) };
}

function formatSseEvent(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export interface DiagnoseHandlerDeps {
  diagnoseFn?: (
    req: DiagnoseRequest,
    options?: { signal?: AbortSignal },
  ) => Promise<AiResult>;
  diagnoseStreamFn?: (
    req: DiagnoseRequest,
    callbacks: StreamCallbacks,
    options?: { signal?: AbortSignal },
  ) => Promise<StreamDiagnoseOutput>;
  rateLimiter?: RateLimiter;
  trustProxy?: boolean;
}

export function createDiagnoseHandler(deps?: DiagnoseHandlerDeps) {
  const diagnoseFn =
    deps?.diagnoseFn ??
    ((req: DiagnoseRequest, options?: { signal?: AbortSignal }) =>
      diagnoseWithAi(req, { signal: options?.signal }));
  const diagnoseStreamFn =
    deps?.diagnoseStreamFn ??
    ((
      req: DiagnoseRequest,
      callbacks: StreamCallbacks,
      options?: { signal?: AbortSignal },
    ) => diagnoseWithAiStream(req, callbacks, { signal: options?.signal }));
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

    const bodyResult = await readRequestBodyWithLimit(request, MAX_BODY_BYTES);
    if (!bodyResult.ok) {
      if (bodyResult.reason === "too_large") {
        return NextResponse.json(
          {
            error: "上传内容总大小超过 4MB 限制，请减少图片数量或压缩后再试。",
            code: "PAYLOAD_TOO_LARGE",
          },
          { status: 413 },
        );
      }
      return NextResponse.json(
        { error: "读取请求内容失败，请重试。", code: "BAD_REQUEST" },
        { status: 400 },
      );
    }
    const rawBody = bodyResult.text;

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

    const trustProxy = deps?.trustProxy ?? process.env.TRUST_PROXY === "true";
    const clientIp = getClientIp(request, trustProxy);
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
      const abortController = new AbortController();
      const onRequestAbort = () => abortController.abort();
      if (request.signal?.aborted) {
        abortController.abort();
      } else {
        request.signal?.addEventListener("abort", onRequestAbort, {
          once: true,
        });
      }
      const detachAbort = () => {
        request.signal?.removeEventListener("abort", onRequestAbort);
      };
      let closed = false;
      const readable = new ReadableStream<Uint8Array>({
        async start(controller) {
          const send = (event: string, data: unknown) => {
            if (closed || abortController.signal.aborted) return;
            try {
              controller.enqueue(encoder.encode(formatSseEvent(event, data)));
            } catch {
              closed = true;
              abortController.abort();
            }
          };

          try {
            if (abortController.signal.aborted) return;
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

            const streamOut = await diagnoseStreamFn(
              input,
              {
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
              },
              { signal: abortController.signal },
            );

            if (abortController.signal.aborted) return;
            const meta: DiagnoseMeta = {
              elapsedMs: Math.max(1, Date.now() - startMs),
              speedMode: input.speedMode,
              ...streamOut.usage,
            };
            send("result", { ...streamOut.result, isDemo: false, meta });
          } catch (err) {
            if (closed || abortController.signal.aborted) {
              return;
            }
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
            detachAbort();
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
          abortController.abort();
          detachAbort();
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

    const abortController = new AbortController();
    const onRequestAbort = () => abortController.abort();
    if (request.signal?.aborted) {
      abortController.abort();
    } else {
      request.signal?.addEventListener("abort", onRequestAbort, { once: true });
    }

    try {
      const result = await diagnoseFn(input, {
        signal: abortController.signal,
      });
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
      if (abortController.signal.aborted) {
        return NextResponse.json(
          { error: "请求已取消。", code: "CLIENT_ABORTED" },
          { status: 499 },
        );
      }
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
    } finally {
      request.signal?.removeEventListener("abort", onRequestAbort);
    }
  };
}
