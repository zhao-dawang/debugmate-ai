import { describe, expect, it } from "vitest";
import {
  AiResultSchema,
  DiagnoseRequestSchema,
  LogbookEntrySchema,
  MAX_BODY_BYTES,
  MAX_DESCRIPTION_LENGTH,
  MAX_IMAGES,
} from "@/lib/schemas";
import {
  AVAILABLE_TOOLS,
  DEFAULT_TOOLS,
  DEMO_CASES,
  QUICK_TAGS,
  filterDemoStepsByTools,
  getDemoResponse,
} from "@/lib/presets";

describe("DiagnoseRequestSchema", () => {
  it("accepts image-only diagnosis with empty description", () => {
    const parsed = DiagnoseRequestSchema.safeParse({
      description: "   ",
      images: ["data:image/jpeg;base64,AAAA"],
      tools: ["万用表"],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.selectedTags).toEqual([]);
      expect(parsed.data.history).toEqual([]);
      expect(parsed.data.skipClarify).toBe(false);
    }
  });

  it("rejects empty description with no images", () => {
    const parsed = DiagnoseRequestSchema.safeParse({ description: "  ", images: [] });
    expect(parsed.success).toBe(false);
  });

  it("rejects descriptions longer than 2000 chars", () => {
    const parsed = DiagnoseRequestSchema.safeParse({
      description: "a".repeat(MAX_DESCRIPTION_LENGTH + 1),
    });
    expect(parsed.success).toBe(false);
  });

  it("rejects more than 2 images or non-image data URLs", () => {
    expect(MAX_IMAGES).toBe(2);
    expect(MAX_BODY_BYTES).toBe(4 * 1024 * 1024);

    const tooMany = DiagnoseRequestSchema.safeParse({
      description: "test",
      images: [
        "data:image/png;base64,AAAA",
        "data:image/png;base64,BBBB",
        "data:image/png;base64,CCCC",
      ],
    });
    const badMime = DiagnoseRequestSchema.safeParse({
      description: "test",
      images: ["data:application/pdf;base64,AAAA"],
    });
    expect(tooMany.success).toBe(false);
    expect(badMime.success).toBe(false);
  });

  it("strips unknown raw image fields from LogbookEntrySchema and requires hadImages boolean", () => {
    const parsed = LogbookEntrySchema.safeParse({
      id: "case-1",
      createdAt: "2026-11-27T10:00:00.000Z",
      title: "5V上电发烫排查",
      faultInput: { description: "5V上电不亮", selectedTags: ["电源灯不亮"] },
      diagnosis: {
        mode: "diagnose",
        summary: "5V上电发烫排查",
        safetyAlerts: ["先断电"],
        probableCauses: [{ title: "短路", likelihood: "高", reason: "连锡" }],
        steps: [
          {
            id: "s1",
            title: "测通断",
            instruction: "蜂鸣档测VCC-GND",
            toolNeeded: "万用表",
            expectedNormal: "不响",
            ifAbnormal: "检查连锡",
          },
        ],
        nextPromptHint: "请反馈测得阻值",
      },
      resolutionNote: "清理了电容连锡",
      hadImages: true,
      images: ["data:image/jpeg;base64,SECRET_RAW_IMAGE"],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect("images" in parsed.data).toBe(false);
      expect(parsed.data.hadImages).toBe(true);
    }
  });
});

describe("presets & Demo Mode", () => {
  it("exports 3 demo cases, 8 quick tags, 6 tools, and default tools", () => {
    expect(DEMO_CASES).toHaveLength(3);
    expect(QUICK_TAGS).toHaveLength(8);
    expect(AVAILABLE_TOOLS).toHaveLength(6);
    expect(DEFAULT_TOOLS).toEqual(["万用表", "电烙铁"]);
  });

  it("returns clarify for overly vague first input, then diagnose when skipClarify or answered", () => {
    const vague = getDemoResponse({
      description: "板子坏了",
      selectedTags: [],
      tools: ["万用表"],
      images: [],
      history: [],
      checkedSteps: [],
      clarificationAnswers: [],
      skipClarify: false,
      demoMode: true,
      speedMode: "fast",
      stream: false,
    });
    expect(vague.mode).toBe("clarify");
    expect(vague.isDemo).toBe(true);
    expect(AiResultSchema.safeParse(vague).success).toBe(true);

    const skipped = getDemoResponse({
      description: "板子坏了",
      selectedTags: [],
      tools: ["万用表"],
      images: [],
      history: [],
      checkedSteps: [],
      clarificationAnswers: [],
      skipClarify: true,
      demoMode: true,
      speedMode: "fast",
      stream: false,
    });
    expect(skipped.mode).toBe("diagnose");
    expect(AiResultSchema.safeParse(skipped).success).toBe(true);
  });

  it("matches all 3 demo cases with valid structured diagnoses and respects tool constraints", () => {
    for (const demoCase of DEMO_CASES) {
      const res = getDemoResponse({
        description: demoCase.description,
        selectedTags: [...demoCase.tags],
        tools: ["万用表"],
        images: [],
        history: [],
        checkedSteps: [],
        clarificationAnswers: [],
        skipClarify: false,
        demoMode: true,
        speedMode: "fast",
        stream: false,
      });
      expect(res.mode).toBe("diagnose");
      expect(AiResultSchema.safeParse(res).success).toBe(true);
      if (res.mode === "diagnose") {
        expect(res.safetyAlerts.length).toBeGreaterThan(0);
        expect(res.steps.length).toBeGreaterThanOrEqual(2);
        for (const step of res.steps) {
          expect(["万用表", "目视/无需工具"]).toContain(step.toolNeeded);
        }
        if (demoCase.id === "uart-silent") {
          expect(res.summary).toContain("串口");
        } else if (demoCase.id === "stepper-vibrate") {
          expect(res.summary).toContain("步进电机");
        } else if (demoCase.id === "power-hot") {
          expect(res.summary).toContain("发烫");
        }
      }
    }
  });

  it.each([
    { tools: [], expected: ["s1"], unavailable: ["USB转TTL模块", "万用表"] },
    { tools: ["万用表"], expected: ["s1", "s3"], unavailable: ["USB转TTL模块"] },
    { tools: ["USB转TTL模块"], expected: ["s1", "s2"], unavailable: ["万用表"] },
    { tools: ["USB转TTL模块", "万用表"], expected: ["s1", "s2", "s3"], unavailable: [] },
  ])("retains exact UART tool requirements for $tools", ({ tools, expected, unavailable }) => {
    const result = getDemoResponse(DiagnoseRequestSchema.parse({
      description: "测试：主板供电正常但串口没有输出，手头的工具由选项提供。",
      tools,
      demoMode: true,
    }));
    if (result.mode !== "diagnose") throw new Error("expected diagnosis");
    expect(result.steps.map((step) => step.id)).toEqual(expected);
    for (const step of result.steps) {
      expect(step.toolNeeded).toBe({ s1: "目视/无需工具", s2: "USB转TTL模块", s3: "万用表" }[step.id]);
    }
    for (const tool of unavailable) expect(result.nextPromptHint).toContain(tool);
    if (unavailable.length) expect(result.nextPromptHint).not.toContain("多少伏");
  });

  it.each([
    { description: "5V 练习板的稳压芯片发烫，已断电。", expected: "核对稳压芯片" },
    { description: "步进电机只抖不转，已断开电源。", expected: "核对细分拨码" },
    { description: "外设状态一直异常，怀疑线束松动。", expected: "断电目视排查" },
  ])("offers a real tool-free step in $description", ({ description, expected }) => {
    const result = getDemoResponse(DiagnoseRequestSchema.parse({ description, tools: [], demoMode: true }));
    if (result.mode !== "diagnose") throw new Error("expected diagnosis");
    expect(AiResultSchema.safeParse(result).success).toBe(true);
    expect(result.steps).toHaveLength(1);
    const [step] = result.steps;
    expect(step.title).toContain(expected);
    expect(step.toolNeeded).toBe("目视/无需工具");
    expect(step.instruction).not.toMatch(/万用表|测量电压|上电测试/);
  });

  it("keeps at least 1 tool-free step in multi-turn follow-up when tools is empty and falls back if all steps require missing tools", () => {
    const followUpRes = getDemoResponse(
      DiagnoseRequestSchema.parse({
        description: "已断电检查完外观，继续下一步",
        tools: [],
        history: [{ role: "assistant", summary: "第 1 轮基础排查" }],
        demoMode: true,
      }),
    );
    expect(followUpRes.mode).toBe("diagnose");
    expect(AiResultSchema.safeParse(followUpRes).success).toBe(true);
    if (followUpRes.mode === "diagnose") {
      expect(followUpRes.steps.length).toBeGreaterThanOrEqual(1);
      for (const step of followUpRes.steps) {
        expect(step.toolNeeded).toBe("目视/无需工具");
      }
      expect(followUpRes.nextPromptHint).toContain("万用表");
    }

    const fallback = filterDemoStepsByTools(
      [
        {
          id: "only-scope",
          title: "抓 SPI 时钟波形",
          instruction: "用示波器探头测 SCK",
          toolNeeded: "示波器",
          expectedNormal: "方波干净",
          ifAbnormal: "查主控时钟",
        },
      ],
      [],
    );
    expect(fallback.steps).toHaveLength(1);
    expect(fallback.steps[0].toolNeeded).toBe("目视/无需工具");
    expect(fallback.omittedTools).toEqual(["示波器"]);
  });
});
