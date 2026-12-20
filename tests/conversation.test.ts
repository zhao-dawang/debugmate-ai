import { describe, expect, it } from "vitest";
import {
  buildClarificationAnswers,
  buildFollowUpHistory,
  buildRoundOneContext,
} from "@/lib/conversation";
import { describeStepObservations } from "@/lib/diagnosis-progress";
import { buildUserMessageContent } from "@/lib/prompt";
import { DiagnoseRequestSchema, type DiagnoseResponse } from "@/lib/schemas";

const SAMPLE_DIAGNOSE: DiagnoseResponse = {
  mode: "diagnose",
  summary: "5V 上电发烫排查",
  safetyAlerts: ["先断电"],
  probableCauses: [
    { title: "3.3V 对地短路", likelihood: "高", reason: "刚焊接易连锡" },
    { title: "稳压芯片焊反", likelihood: "中", reason: "极性接反" },
  ],
  steps: [
    {
      id: "s1",
      title: "测 VCC-GND 阻值",
      instruction: "蜂鸣档测量",
      toolNeeded: "万用表",
      expectedNormal: "不响",
      ifAbnormal: "检查连锡",
    },
  ],
  nextPromptHint: "汇报阻值",
};

describe("conversation helpers (review fix #1 & #3)", () => {
  it("snapshots Round 1 description and clarification answers within 1000 chars", () => {
    const ctx = buildRoundOneContext(
      "AMS1117-3.3 首次上电发烫",
      [{ question: "供电电压是多少？", answer: "5V 直流电源" }],
      true,
    );
    expect(ctx).toContain("AMS1117-3.3 首次上电发烫");
    expect(ctx).toContain("5V 直流电源");
    expect(ctx.length).toBeLessThanOrEqual(1000);

    const imageOnly = buildRoundOneContext("   ", [], true);
    expect(imageOnly).toContain("图片");
    expect(imageOnly.length).toBeLessThanOrEqual(1000);
  });

  it("preserves Round 1 fault context in follow-up history and caps total turns to <= 12", () => {
    const rounds = Array.from({ length: 8 }, (_, idx) => ({
      userFeedback:
        idx === 0
          ? buildRoundOneContext("STM32 板卡 5V 上电发烫", [], false)
          : `第 ${idx + 1} 轮测量结果：电压 ${(3.3 - idx * 0.1).toFixed(1)}V`,
      diagnosis: { ...SAMPLE_DIAGNOSE, summary: `第 ${idx + 1} 轮排查摘要` },
    }));

    const history = buildFollowUpHistory(rounds);
    expect(history.length).toBeLessThanOrEqual(12);
    // Round 1 original fault context must still be preserved even when trimmed!
    expect(history[0].role).toBe("user");
    expect(history[0].summary).toContain("STM32 板卡 5V 上电发烫");
    for (const turn of history) {
      expect(turn.summary.length).toBeLessThanOrEqual(1000);
    }

    const reqCheck = DiagnoseRequestSchema.safeParse({
      description: "最新测量结果：3.3V 输出 1.2V",
      history,
    });
    expect(reqCheck.success).toBe(true);
  });

  it("truncates long clarify questions (<=300) and custom answers (<=500) so Zod never rejects them", () => {
    const answers = buildClarificationAnswers(
      [{ id: "q1", question: "问".repeat(400), options: ["A", "B"] }],
      { q1: "答".repeat(700) },
    );
    expect(answers).toHaveLength(1);
    expect(answers[0].question.length).toBeLessThanOrEqual(300);
    expect(answers[0].answer.length).toBeLessThanOrEqual(500);

    const parsed = DiagnoseRequestSchema.safeParse({
      description: "板子坏了",
      clarificationAnswers: answers,
    });
    expect(parsed.success).toBe(true);
  });

  it("keeps historical round observations in history while sending latest round observations only via checkedSteps", () => {
    const round2Diagnosis: DiagnoseResponse = {
      ...SAMPLE_DIAGNOSE,
      summary: "第 2 轮隔离负载排查",
      steps: [
        {
          id: "s2",
          title: "断开后级负载复测 3.3V",
          instruction: "拔掉外设再测电压",
          toolNeeded: "万用表",
          expectedNormal: "恢复 3.3V",
          ifAbnormal: "检查稳压芯片本体",
        },
      ],
    };

    const rounds = [
      {
        userFeedback: buildRoundOneContext("5V 上电芯片发烫", [], false),
        diagnosis: SAMPLE_DIAGNOSE,
        observations: [{ stepId: "s1", outcome: "abnormal" as const }],
      },
      {
        userFeedback: "蜂鸣档持续响，阻值接近 0 欧",
        diagnosis: round2Diagnosis,
        observations: [{ stepId: "s2", outcome: "normal" as const }],
      },
    ];

    const history = buildFollowUpHistory(rounds);
    const checkedSteps = describeStepObservations(
      rounds[1].diagnosis.steps,
      rounds[1].observations,
    );

    expect(history).toHaveLength(5);
    expect(history.filter((turn) => turn.summary.includes("测 VCC-GND 阻值"))).toHaveLength(2); // Round 1 assistant steps + Round 1 observation
    expect(history.some((turn) => turn.summary.includes("检查结果（仅用户标记，未包含读数）：用户标记：发现异常｜测 VCC-GND 阻值"))).toBe(true);
    expect(history.some((turn) => turn.summary.includes("用户标记：符合正常参考｜断开后级负载复测 3.3V"))).toBe(false);
    expect(checkedSteps).toEqual(["用户标记：符合正常参考｜断开后级负载复测 3.3V"]);

    const prompt = buildUserMessageContent(
      DiagnoseRequestSchema.parse({
        description: "拔掉外设后电压回到了 3.3V",
        tools: ["万用表"],
        history,
        checkedSteps,
      }),
    );
    expect(typeof prompt).toBe("string");
    if (typeof prompt === "string") {
      const [beforeChecked, afterChecked] = prompt.split("【用户记录的排查结果");
      expect(beforeChecked).toContain("用户标记：发现异常｜测 VCC-GND 阻值");
      expect(beforeChecked).not.toContain("用户标记：符合正常参考｜断开后级负载复测 3.3V");
      expect(afterChecked).toContain("用户标记：符合正常参考｜断开后级负载复测 3.3V");
      expect(prompt.split("用户标记：符合正常参考｜断开后级负载复测 3.3V")).toHaveLength(2);
    }
  });
});
