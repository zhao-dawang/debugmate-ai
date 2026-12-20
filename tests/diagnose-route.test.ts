import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/diagnose/route";
import { createDiagnoseHandler, getClientIp } from "@/lib/diagnose-handler";
import { AiServiceError } from "@/lib/ai-client";
import { createRateLimiter } from "@/lib/rate-limit";
import { MAX_BODY_BYTES, type DiagnoseRequest, type DiagnoseResponse } from "@/lib/schemas";

const MOCK_DIAGNOSE: DiagnoseResponse = {
  mode: "diagnose",
  summary: "串口 TX/RX 接线排查",
  safetyAlerts: ["切换接线前先断电，核对 3.3V/5V 电平跳线"],
  probableCauses: [
    { title: "TX/RX 未交叉连接", likelihood: "高", reason: "最常见接线错误" },
  ],
  steps: [
    {
      id: "s1",
      title: "检查交叉连接与共地",
      instruction: "确认模块 TX 接板子 RX、RX 接 TX 且 GND 相连",
      toolNeeded: "目视/无需工具",
      expectedNormal: "正确交叉且共地可靠",
      ifAbnormal: "调换 TX/RX 并补接 GND",
    },
  ],
  nextPromptHint: "请反馈短接自测结果",
};

function makeJsonRequest(
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request("http://localhost:3000/api/diagnose", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /api/diagnose", () => {
  it("returns 413 when Content-Length or actual body exceeds 4MB", async () => {
    const handler = createDiagnoseHandler();
    const headerTooBig = makeJsonRequest(
      { description: "small" },
      { "content-length": String(MAX_BODY_BYTES + 1) },
    );
    const res1 = await handler(headerTooBig);
    expect(res1.status).toBe(413);
    const json1 = (await res1.json()) as { error: string };
    expect(json1.error).toContain("4MB");

    const hugeRaw = JSON.stringify({
      description: "a",
      extra: "x".repeat(MAX_BODY_BYTES + 100),
    });
    const res2 = await handler(makeJsonRequest(hugeRaw));
    expect(res2.status).toBe(413);
  });

  it("cancels and returns 413 for chunked streaming body exceeding 4MB without Content-Length", async () => {
    const handler = createDiagnoseHandler();
    let chunksPulled = 0;
    let streamCancelled = false;
    const chunkSize = 512 * 1024; // 512KB per chunk; 9 chunks = 4.5MB > 4MB

    const oversizedStream = new ReadableStream<Uint8Array>({
      pull(controller) {
        chunksPulled++;
        controller.enqueue(new Uint8Array(chunkSize).fill(0x61));
      },
      cancel() {
        streamCancelled = true;
      },
    });

    const chunkedReq = new Request("http://localhost:3000/api/diagnose", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: oversizedStream,
      // @ts-expect-error Node fetch requires duplex: "half" for streaming request bodies
      duplex: "half",
    });

    expect(chunkedReq.headers.get("content-length")).toBeNull();
    const res = await handler(chunkedReq);
    expect(res.status).toBe(413);
    const json = (await res.json()) as { code: string; error: string };
    expect(json.code).toBe("PAYLOAD_TOO_LARGE");
    expect(streamCancelled).toBe(true);
    expect(chunksPulled).toBeLessThanOrEqual(10);
  });

  it("returns 400 on invalid JSON or Zod validation failure", async () => {
    const handler = createDiagnoseHandler();

    const badJson = await handler(makeJsonRequest("{invalid"));
    expect(badJson.status).toBe(400);

    const emptyBoth = await handler(
      makeJsonRequest({ description: "  ", images: [] }),
    );
    expect(emptyBoth.status).toBe(400);

    const tooManyImages = await handler(
      makeJsonRequest({
        description: "测试",
        images: [
          "data:image/jpeg;base64,AA",
          "data:image/jpeg;base64,BB",
          "data:image/jpeg;base64,CC",
        ],
      }),
    );
    expect(tooManyImages.status).toBe(400);
  });

  it("returns 200 with isDemo=true in demoMode without invoking live AI or rate limiter", async () => {
    let aiCalled = false;
    const tightLimiter = createRateLimiter({ maxRequests: 1, windowMs: 60_000 });
    const handler = createDiagnoseHandler({
      rateLimiter: tightLimiter,
      diagnoseFn: async () => {
        aiCalled = true;
        return MOCK_DIAGNOSE;
      },
    });

    // Call twice to prove demo mode bypasses live rate limit
    for (let i = 0; i < 2; i++) {
      const res = await handler(
        makeJsonRequest({
          description: "5V 上电后电源灯不亮，芯片发烫",
          tools: ["万用表"],
          demoMode: true,
        }),
      );
      expect(res.status).toBe(200);
      const data = (await res.json()) as { mode: string; isDemo: boolean };
      expect(data.mode).toBe("diagnose");
      expect(data.isDemo).toBe(true);
    }
    expect(aiCalled).toBe(false);
  });

  it("returns 429 with Retry-After header when live AI requests exceed IP limit", async () => {
    const limiter = createRateLimiter({ maxRequests: 1, windowMs: 60_000 });
    const handler = createDiagnoseHandler({
      rateLimiter: limiter,
      diagnoseFn: async () => MOCK_DIAGNOSE,
    });

    const first = await handler(
      makeJsonRequest(
        { description: "串口没数据", tools: ["万用表"] },
        { "x-forwarded-for": "10.0.0.1" },
      ),
    );
    expect(first.status).toBe(200);

    const second = await handler(
      makeJsonRequest(
        { description: "串口没数据", tools: ["万用表"] },
        { "x-forwarded-for": "10.0.0.1" },
      ),
    );
    expect(second.status).toBe(429);
    expect(Number(second.headers.get("retry-after"))).toBeGreaterThan(0);
    const data = (await second.json()) as { error: string; code: string };
    expect(data.code).toBe("RATE_LIMITED");
    expect(data.error).toContain("演示模式");
  });

  it("prevents X-Forwarded-For spoofing by default and uses rightmost hop / x-real-ip only when TRUST_PROXY is enabled", async () => {
    const defaultLimiter = createRateLimiter({ maxRequests: 1, windowMs: 60_000 });
    const defaultHandler = createDiagnoseHandler({
      rateLimiter: defaultLimiter,
      diagnoseFn: async () => MOCK_DIAGNOSE,
    });

    const r1 = await defaultHandler(
      makeJsonRequest(
        { description: "串口没数据", tools: ["万用表"] },
        { "x-forwarded-for": "1.1.1.1" },
      ),
    );
    expect(r1.status).toBe(200);

    // Spoofing a different X-Forwarded-For header must NOT bypass rate limit when TRUST_PROXY is off
    const r2 = await defaultHandler(
      makeJsonRequest(
        { description: "串口没数据", tools: ["万用表"] },
        { "x-forwarded-for": "2.2.2.2" },
      ),
    );
    expect(r2.status).toBe(429);

    // When trustProxy is enabled, use rightmost proxy-appended hop (immune to prepended fake hops)
    const proxyLimiter = createRateLimiter({ maxRequests: 1, windowMs: 60_000 });
    const proxyHandler = createDiagnoseHandler({
      rateLimiter: proxyLimiter,
      trustProxy: true,
      diagnoseFn: async () => MOCK_DIAGNOSE,
    });

    const p1 = await proxyHandler(
      makeJsonRequest(
        { description: "串口没数据", tools: ["万用表"] },
        { "x-forwarded-for": "1.1.1.1, 203.0.113.9" },
      ),
    );
    expect(p1.status).toBe(200);

    const p2 = await proxyHandler(
      makeJsonRequest(
        { description: "串口没数据", tools: ["万用表"] },
        { "x-forwarded-for": "9.9.9.9, 203.0.113.9" },
      ),
    );
    expect(p2.status).toBe(429);

    const p3 = await proxyHandler(
      makeJsonRequest(
        { description: "串口没数据", tools: ["万用表"] },
        { "x-forwarded-for": "9.9.9.9, 203.0.113.10" },
      ),
    );
    expect(p3.status).toBe(200);

    // x-real-ip precedence and <=64 char normalization
    const longRealIpReq = makeJsonRequest(
      { description: "x" },
      { "x-real-ip": `  ${"A".repeat(100)}  ` },
    );
    expect(getClientIp(longRealIpReq, false)).toBe("local");
    const normalized = getClientIp(longRealIpReq, true);
    expect(normalized.length).toBe(64);
    expect(normalized).toBe("a".repeat(64));
  });

  it("delegates valid live follow-up requests to diagnoseFn and returns isDemo=false", async () => {
    const received: DiagnoseRequest[] = [];
    const handler = createDiagnoseHandler({
      rateLimiter: createRateLimiter({ maxRequests: 10, windowMs: 60_000 }),
      diagnoseFn: async (req) => {
        received.push(req);
        return MOCK_DIAGNOSE;
      },
    });

    const res = await handler(
      makeJsonRequest({
        description: "测了 VCC-GND 没短路，但 3.3V 输出只有 1.2V",
        tools: ["万用表"],
        history: [{ role: "assistant", summary: "第1轮电源排查" }],
        checkedSteps: ["断电测电源对地是否短路"],
      }),
    );

    expect(res.status).toBe(200);
    const data = (await res.json()) as DiagnoseResponse & { isDemo: boolean };
    expect(data.isDemo).toBe(false);
    expect(data.summary).toBe(MOCK_DIAGNOSE.summary);
    expect(received[0]?.checkedSteps).toEqual(["断电测电源对地是否短路"]);
    expect(received[0]?.history).toHaveLength(1);
  });

  it("translates AiServiceError into matching HTTP status with Chinese error message", async () => {
    const handler = createDiagnoseHandler({
      rateLimiter: createRateLimiter({ maxRequests: 10, windowMs: 60_000 }),
      diagnoseFn: async () => {
        throw new AiServiceError({
          status: 401,
          code: "AI_AUTH_FAILED",
          userMessage: "API Key 无效，请检查 .env.local",
        });
      },
    });

    const res = await handler(makeJsonRequest({ description: "测试故障" }));
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error: string; code: string };
    expect(body).toEqual({
      error: "API Key 无效，请检查 .env.local",
      code: "AI_AUTH_FAILED",
    });
  });

  it("exports a working Next.js POST handler that handles Demo Mode directly", async () => {
    const res = await POST(
      makeJsonRequest({ description: "板子坏了", demoMode: true }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { mode: string; isDemo: boolean };
    expect(body.mode).toBe("clarify");
    expect(body.isDemo).toBe(true);
  });

  it("streams SSE events (status, progress, result with meta) when stream=true", async () => {
    const handler = createDiagnoseHandler({
      rateLimiter: createRateLimiter({ maxRequests: 10, windowMs: 60_000 }),
      diagnoseStreamFn: async (_req, callbacks) => {
        callbacks.onThinkingDelta?.("思考短路路径");
        const raw = JSON.stringify(MOCK_DIAGNOSE);
        callbacks.onContentDelta?.(raw.slice(0, 60));
        callbacks.onContentDelta?.(raw.slice(60));
        return {
          result: MOCK_DIAGNOSE,
          usage: { promptTokens: 150, completionTokens: 250, totalTokens: 400 },
        };
      },
    });

    const res = await handler(
      makeJsonRequest({
        description: "串口收不到数据",
        tools: ["万用表"],
        speedMode: "fast",
        stream: true,
      }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(res.headers.get("cache-control")).toContain("no-store");
    const sseText = await res.text();
    expect(sseText).toContain("event: status");
    expect(sseText).toContain("event: thinking");
    expect(sseText).toContain("event: progress");
    expect(sseText).toContain("event: result");
    expect(sseText).toContain('"totalTokens":400');
  });

  it("handles early client SSE stream cancellation cleanly and propagates AbortSignal upstream", async () => {
    let releaseStream!: () => void;
    let receivedSignal: AbortSignal | undefined;
    const handler = createDiagnoseHandler({
      diagnoseStreamFn: async (_req, callbacks, options) => {
        receivedSignal = options?.signal;
        callbacks.onThinkingDelta?.("开始分析...");
        await new Promise<void>((resolve) => {
          releaseStream = resolve;
        });
        callbacks.onContentDelta?.('{"mode":"diagnose","summary":"late"}');
        return { result: MOCK_DIAGNOSE };
      },
    });

    const res = await handler(
      makeJsonRequest({
        description: "板子无输出",
        tools: ["万用表"],
        speedMode: "deep",
        stream: true,
      }),
    );

    const reader = res.body!.getReader();
    const firstChunk = await reader.read();
    expect(firstChunk.done).toBe(false);
    expect(receivedSignal).toBeDefined();
    expect(receivedSignal?.aborted).toBe(false);

    // 模拟用户在生成中途点击「新建排查」取消连接
    await reader.cancel();
    expect(receivedSignal?.aborted).toBe(true);
    releaseStream();
    await new Promise((r) => setTimeout(r, 10));
  });

  it("propagates request.signal abort to SSE diagnoseStreamFn", async () => {
    const reqAbort = new AbortController();
    let upstreamSignal: AbortSignal | undefined;
    let releaseStream!: () => void;
    const handler = createDiagnoseHandler({
      diagnoseStreamFn: async (_req, callbacks, options) => {
        upstreamSignal = options?.signal;
        callbacks.onThinkingDelta?.("推理中...");
        await new Promise<void>((resolve) => {
          releaseStream = resolve;
        });
        return { result: MOCK_DIAGNOSE };
      },
    });

    const req = new Request("http://localhost:3000/api/diagnose", {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: reqAbort.signal,
      body: JSON.stringify({
        description: "板子无输出",
        tools: ["万用表"],
        speedMode: "deep",
        stream: true,
      }),
    });

    const res = await handler(req);
    const reader = res.body!.getReader();
    await reader.read();
    expect(upstreamSignal?.aborted).toBe(false);

    reqAbort.abort();
    expect(upstreamSignal?.aborted).toBe(true);
    releaseStream();
    await reader.cancel();
  });
});
