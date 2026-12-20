import { describe, expect, it } from "vitest";
import {
  buildSystemPrompt,
  buildUserMessageContent,
  canAllowClarify,
} from "@/lib/prompt";
import {
  AiServiceError,
  buildCompletionBody,
  buildOpenAiClientOptions,
  diagnoseWithAi,
  diagnoseWithAiStream,
  loadAiConfig,
  stripJsonFences,
  type CompletionParams,
} from "@/lib/ai-client";
import type { DiagnoseRequest, DiagnoseResponse } from "@/lib/schemas";

const BASE_REQ: DiagnoseRequest = {
  description: "5V上电后电源灯不亮，AMS1117芯片发烫",
  selectedTags: ["刚焊完首次上电", "芯片/板子发烫"],
  tools: ["万用表", "电烙铁"],
  images: [],
  history: [],
  checkedSteps: [],
  clarificationAnswers: [],
  skipClarify: false,
  demoMode: false,
  speedMode: "fast",
  stream: false,
};

const VALID_DIAGNOSE: DiagnoseResponse = {
  mode: "diagnose",
  summary: "5V 上电电源灯不亮且稳压芯片发烫",
  safetyAlerts: ["先断电，避免持续短路烧毁芯片"],
  probableCauses: [
    { title: "3.3V 电源对地短路", likelihood: "高", reason: "刚焊接最易出现连锡" },
  ],
  steps: [
    {
      id: "s1",
      title: "断电测 VCC-GND 阻值",
      instruction: "用万用表蜂鸣档测量 3.3V 与 GND",
      toolNeeded: "万用表",
      expectedNormal: "不持续长鸣",
      ifAbnormal: "检查连锡或反焊器件",
    },
  ],
  nextPromptHint: "测完后请反馈通断结果与输出电压",
};

describe("prompt builder", () => {
  it("enforces max-1-clarify rule via canAllowClarify", () => {
    expect(canAllowClarify(BASE_REQ)).toBe(true);
    expect(canAllowClarify({ ...BASE_REQ, skipClarify: true })).toBe(false);
    expect(
      canAllowClarify({
        ...BASE_REQ,
        history: [{ role: "assistant", summary: "第1轮排查" }],
      }),
    ).toBe(false);
    expect(
      canAllowClarify({
        ...BASE_REQ,
        clarificationAnswers: [{ question: "刚焊完？", answer: "是" }],
      }),
    ).toBe(false);
  });

  it("embeds tools, safety, anti-pinout-hallucination, JSON schema, and clarify policy", () => {
    const promptAllow = buildSystemPrompt(BASE_REQ);
    expect(promptAllow).toContain("万用表");
    expect(promptAllow).toContain("电烙铁");
    expect(promptAllow).toContain("JSON");
    expect(promptAllow).toContain("safetyAlerts");
    expect(promptAllow).toContain("Datasheet");
    expect(promptAllow).toContain('"mode": "clarify"');

    const promptForbid = buildSystemPrompt({ ...BASE_REQ, skipClarify: true });
    expect(promptForbid).toContain("严禁返回 clarify");
  });

  it("builds multimodal content with image_url and includes follow-up history/checkedSteps/clarifications", () => {
    const multimodal = buildUserMessageContent({
      ...BASE_REQ,
      images: ["data:image/jpeg;base64,AAAA"],
      history: [{ role: "assistant", summary: "建议先测短路" }],
      checkedSteps: ["断电测 VCC-GND 阻值"],
      clarificationAnswers: [{ question: "是否刚焊完？", answer: "刚焊完首次上电" }],
    });

    expect(Array.isArray(multimodal)).toBe(true);
    if (Array.isArray(multimodal)) {
      const textPart = multimodal.find((p) => p.type === "text");
      const imagePart = multimodal.find((p) => p.type === "image_url");
      expect(textPart && textPart.type === "text" ? textPart.text : "").toContain(
        "断电测 VCC-GND 阻值",
      );
      expect(textPart && textPart.type === "text" ? textPart.text : "").toContain(
        "建议先测短路",
      );
      expect(textPart && textPart.type === "text" ? textPart.text : "").toContain(
        "刚焊完首次上电",
      );
      expect(imagePart).toEqual({
        type: "image_url",
        image_url: { url: "data:image/jpeg;base64,AAAA" },
      });
    }
  });
});

describe("ai-client", () => {
  it("loads default DeepSeek config, sets maxRetries=0 with gateway-safe timeout, and strips JSON markdown fences", () => {
    const cfg = loadAiConfig({ AI_API_KEY: "sk-test-123" });
    expect(cfg.apiKey).toBe("sk-test-123");
    expect(cfg.baseURL).toBe("https://api.deepseek.com");
    expect(cfg.model).toBe("deepseek-flash");

    const clientOpts = buildOpenAiClientOptions(cfg);
    expect(clientOpts.maxRetries).toBe(0);
    expect(clientOpts.timeout).toBeLessThanOrEqual(30_000);

    expect(stripJsonFences("```json\n{\"a\":1}\n```")).toBe('{"a":1}');
    expect(stripJsonFences("  {\"b\":2}  ")).toBe('{"b":2}');
    expect(
      stripJsonFences("这是给你的 JSON 结果：\n```json\n{\"c\":3}\n```\n请查收"),
    ).toBe('{"c":3}');

    // Pure valid JSON whose string field contains a markdown code block must NOT be corrupted
    const jsonWithCodeBlock = JSON.stringify({
      instruction: "检查串口参数：\n```text\n115200 8N1\n```",
    });
    expect(stripJsonFences(`  ${jsonWithCodeBlock}  `)).toBe(jsonWithCodeBlock);

    // Outer fenced JSON that also contains an inner code block should strip only the outer fence
    expect(stripJsonFences(`\`\`\`json\n${jsonWithCodeBlock}\n\`\`\``)).toBe(
      jsonWithCodeBlock,
    );
  });

  it("rejects placeholder API keys from .env.example (DeepSeek/Zhipu/Bailian) and returns cloud-friendly Chinese hints", async () => {
    for (const placeholder of [
      "your_deepseek_api_key_here",
      "your_zhipu_api_key_here",
      "your_bailian_api_key_here",
    ]) {
      await expect(
        diagnoseWithAi(BASE_REQ, {
          config: { apiKey: placeholder, baseURL: "https://api.deepseek.com", model: "deepseek-flash" },
        }),
      ).rejects.toMatchObject({ status: 503, code: "AI_KEY_MISSING" });
    }

    try {
      await diagnoseWithAi(BASE_REQ, {
        config: { apiKey: "sk-bad", baseURL: "https://api.deepseek.com", model: "deepseek-flash" },
        createCompletion: async () => {
          throw Object.assign(new Error("Unauthorized"), { status: 401 });
        },
      });
      expect.fail("expected 401 error");
    } catch (err) {
      expect(err).toBeInstanceOf(AiServiceError);
      expect((err as AiServiceError).userMessage).toContain("环境变量");
    }
  });

  it("disables DeepSeek thinking in fast mode, enables low thinking in deep mode, and omits thinking for third-party providers", () => {
    const dsCfg = {
      apiKey: "sk-test",
      baseURL: "https://api.deepseek.com",
      model: "deepseek-flash",
    };
    const fastBody = buildCompletionBody(dsCfg, { ...BASE_REQ, speedMode: "fast" }, []);
    expect(fastBody.thinking).toEqual({ type: "disabled" });
    expect(fastBody.max_tokens).toBe(1200);

    const deepBody = buildCompletionBody(dsCfg, { ...BASE_REQ, speedMode: "deep" }, []);
    expect(deepBody.thinking).toEqual({ type: "enabled" });
    expect(deepBody.reasoning_effort).toBe("low");
    expect(deepBody.max_tokens).toBe(2048);

    const zhipuBody = buildCompletionBody(
      { apiKey: "sk-z", baseURL: "https://open.bigmodel.cn/api/paas/v4", model: "glm-4v-flash" },
      { ...BASE_REQ, speedMode: "fast" },
      [],
    );
    expect("thinking" in zhipuBody).toBe(false);
  });

  it("streams thinking and content deltas via diagnoseWithAiStream and returns validated result with usage metadata", async () => {
    const events: Array<{ type: string; value?: string }> = [];
    const output = await diagnoseWithAiStream(
      { ...BASE_REQ, speedMode: "deep", stream: true },
      {
        onThinkingDelta: (delta) => events.push({ type: "thinking", value: delta }),
        onContentDelta: (delta) => events.push({ type: "content", value: delta }),
      },
      {
        config: { apiKey: "sk-test", baseURL: "https://api.deepseek.com", model: "deepseek-flash" },
        createStream: async function* () {
          yield { reasoningDelta: "先判断是否有电源短路..." };
          const jsonStr = JSON.stringify(VALID_DIAGNOSE);
          yield { contentDelta: jsonStr.slice(0, 40) };
          yield { contentDelta: jsonStr.slice(40) };
          yield {
            usage: { promptTokens: 200, completionTokens: 320, reasoningTokens: 80, totalTokens: 520 },
          };
        },
      },
    );

    expect(output.result).toEqual(VALID_DIAGNOSE);
    expect(output.usage?.totalTokens).toBe(520);
    expect(events.some((e) => e.type === "thinking")).toBe(true);
    expect(events.some((e) => e.type === "content")).toBe(true);
  });

  it("stops streaming immediately on AbortSignal and skips repair completion retry", async () => {
    const controller = new AbortController();
    let repairCalled = false;
    let passedSignal: AbortSignal | undefined;

    await expect(
      diagnoseWithAiStream(
        { ...BASE_REQ, speedMode: "deep", stream: true },
        {},
        {
          config: {
            apiKey: "sk-test",
            baseURL: "https://api.deepseek.com",
            model: "deepseek-flash",
          },
          signal: controller.signal,
          createStream: async function* (_params, options) {
            passedSignal = options?.signal;
            // Truncated invalid JSON before client disconnects
            yield { contentDelta: '{"mode":"diagnose","sum' };
            controller.abort();
            yield { contentDelta: 'mary":"ignored"}' };
          },
          createCompletion: async () => {
            repairCalled = true;
            return JSON.stringify(VALID_DIAGNOSE);
          },
        },
      ),
    ).rejects.toMatchObject({ status: 499, code: "CLIENT_ABORTED" });

    expect(passedSignal).toBe(controller.signal);
    expect(repairCalled).toBe(false);
  });

  it("skips repair completion in diagnoseWithAi when AbortSignal triggers after malformed first output", async () => {
    const controller = new AbortController();
    let calls = 0;

    await expect(
      diagnoseWithAi(BASE_REQ, {
        config: {
          apiKey: "sk-test",
          baseURL: "https://api.deepseek.com",
          model: "deepseek-flash",
        },
        signal: controller.signal,
        createCompletion: async () => {
          calls++;
          controller.abort();
          return "{ broken json";
        },
      }),
    ).rejects.toMatchObject({ status: 499, code: "CLIENT_ABORTED" });

    expect(calls).toBe(1);
  });

  it("parses markdown-fenced valid JSON and enforces json_object + speed-aware max_tokens", async () => {
    const seenParams: CompletionParams[] = [];
    const result = await diagnoseWithAi(BASE_REQ, {
      config: { apiKey: "sk-test", baseURL: "https://api.deepseek.com", model: "deepseek-flash" },
      createCompletion: async (params) => {
        seenParams.push(params);
        return `\`\`\`json\n${JSON.stringify(VALID_DIAGNOSE)}\n\`\`\``;
      },
    });

    expect(result).toEqual(VALID_DIAGNOSE);
    expect(seenParams).toHaveLength(1);
    expect(seenParams[0].model).toBe("deepseek-flash");
    expect(seenParams[0].response_format).toEqual({ type: "json_object" });
    expect(seenParams[0].max_tokens).toBe(1200);
  });

  it("retries once on malformed JSON and succeeds on repaired second output", async () => {
    let calls = 0;
    const result = await diagnoseWithAi(BASE_REQ, {
      config: { apiKey: "sk-test", baseURL: "https://api.deepseek.com", model: "deepseek-flash" },
      createCompletion: async () => {
        calls++;
        if (calls === 1) return "{ broken json";
        return JSON.stringify(VALID_DIAGNOSE);
      },
    });

    expect(calls).toBe(2);
    expect(result).toEqual(VALID_DIAGNOSE);
  });

  it("retries once when LLM illegally returns clarify while skipClarify=true, and throws 502 if retry also fails", async () => {
    const illegalClarify = JSON.stringify({
      mode: "clarify",
      briefUnderstanding: "再问问",
      questions: [{ id: "q1", question: "啥电压？", options: ["5V", "12V"] }],
    });

    let calls = 0;
    const repaired = await diagnoseWithAi(
      { ...BASE_REQ, skipClarify: true },
      {
        config: { apiKey: "sk-test", baseURL: "https://api.deepseek.com", model: "deepseek-flash" },
        createCompletion: async () => {
          calls++;
          return calls === 1 ? illegalClarify : JSON.stringify(VALID_DIAGNOSE);
        },
      },
    );
    expect(calls).toBe(2);
    expect(repaired.mode).toBe("diagnose");

    let failCalls = 0;
    await expect(
      diagnoseWithAi(
        { ...BASE_REQ, history: [{ role: "assistant", summary: "round 1" }] },
        {
          config: { apiKey: "sk-test", baseURL: "https://api.deepseek.com", model: "deepseek-flash" },
          createCompletion: async () => {
            failCalls++;
            return illegalClarify;
          },
        },
      ),
    ).rejects.toMatchObject({ status: 502, code: "AI_INVALID_RESPONSE" });
    expect(failCalls).toBe(2);
  });

  it("maps missing key, 401, 402, 429, and timeout to friendly Chinese errors without leaking the API key", async () => {
    const secretKey = "sk-super-secret-value-999";

    await expect(
      diagnoseWithAi(BASE_REQ, {
        config: { apiKey: "", baseURL: "https://api.deepseek.com", model: "deepseek-flash" },
      }),
    ).rejects.toMatchObject({ status: 503, code: "AI_KEY_MISSING" });

    const cases: Array<{ err: unknown; status: number; code: string }> = [
      { err: Object.assign(new Error(`Invalid ${secretKey}`), { status: 401 }), status: 401, code: "AI_AUTH_FAILED" },
      { err: Object.assign(new Error("Insufficient balance"), { status: 402 }), status: 402, code: "AI_INSUFFICIENT_BALANCE" },
      { err: Object.assign(new Error("Rate limit"), { status: 429 }), status: 429, code: "AI_RATE_LIMITED" },
      { err: Object.assign(new Error("Request timed out"), { name: "APIConnectionTimeoutError" }), status: 504, code: "AI_TIMEOUT" },
    ];

    for (const c of cases) {
      try {
        await diagnoseWithAi(BASE_REQ, {
          config: { apiKey: secretKey, baseURL: "https://api.deepseek.com", model: "deepseek-flash" },
          createCompletion: async () => {
            throw c.err;
          },
        });
        expect.fail("should have thrown");
      } catch (err) {
        expect(err).toBeInstanceOf(AiServiceError);
        const serviceErr = err as AiServiceError;
        expect(serviceErr.status).toBe(c.status);
        expect(serviceErr.code).toBe(c.code);
        expect(serviceErr.userMessage).not.toContain(secretKey);
        expect(serviceErr.userMessage).toContain("演示模式");
      }
    }
  });
});
