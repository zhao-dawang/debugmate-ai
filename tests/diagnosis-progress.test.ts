import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DiagnosisSteps } from "@/components/DiagnosisSteps";
import { buildFollowUpHistory } from "@/lib/conversation";
import {
  describeStepObservations,
  getStepProgress,
  resolveGuidedStepView,
  updateStepObservation,
} from "@/lib/diagnosis-progress";
import { exportDiagnosisToMarkdown } from "@/lib/logbook";
import type { DiagnoseResponse } from "@/lib/schemas";

const diagnosis: DiagnoseResponse = {
  mode: "diagnose",
  summary: "检查练习板",
  safetyAlerts: ["先断电"],
  probableCauses: [{ title: "可能接触不良", reason: "尚未检查", likelihood: "中" }],
  steps: ["连接器", "指示灯", "外观"].map((title, index) => ({
    id: String(index), title, instruction: "断电目视",
    toolNeeded: "目视/无需工具", expectedNormal: "无明显松动", ifAbnormal: "记录所在位置",
  })),
  nextPromptHint: "反馈实际现象",
};

describe("guided step observations", () => {
  it("records both outcomes, tracks an abnormal prerequisite ahead of the next pending step, and allows undo", () => {
    const first = updateStepObservation([], "0", "normal");
    const two = updateStepObservation(first, "1", "abnormal");
    expect(getStepProgress(diagnosis.steps, two)).toEqual({
      stepStates: ["normal", "abnormal", undefined], recorded: 2,
      abnormalIndex: 1, pendingIndex: 2,
    });
    const corrected = updateStepObservation(two, "1", null);
    expect(corrected).toEqual(first);
    expect(getStepProgress(diagnosis.steps, corrected)).toMatchObject({ recorded: 1, pendingIndex: 1, abnormalIndex: -1 });
  });

  it("does not count unknown steps or duplicate a corrected observation", () => {
    const changed = updateStepObservation(updateStepObservation([], "1", "abnormal"), "1", "normal");
    const withUnknown = updateStepObservation(changed, "old", "abnormal");
    expect(describeStepObservations(diagnosis.steps, withUnknown)).toEqual(["用户标记：符合正常参考｜指示灯"]);
  });

  it("carries historical observations into history without duplicating the latest round, and preserves report labels", () => {
    const round1Obs = updateStepObservation([], "0", "abnormal");
    const round2Obs = updateStepObservation([], "1", "normal");

    // 最新一轮观察结果通过 checkedSteps 传递，不再重复写入 history 末尾
    const singleRoundHistory = buildFollowUpHistory([
      { userFeedback: "测试练习板", diagnosis, observations: round1Obs },
    ]);
    expect(singleRoundHistory).toHaveLength(2);
    expect(singleRoundHistory.at(-1)?.role).toBe("assistant");
    expect(singleRoundHistory.some((turn) => turn.summary.includes("检查结果"))).toBe(false);

    // 历史轮次的观察结果保留在 history 中，最新一轮不重复写入
    const multiRoundHistory = buildFollowUpHistory([
      { userFeedback: "测试练习板", diagnosis, observations: round1Obs },
      { userFeedback: "补充现象", diagnosis, observations: round2Obs },
    ]);
    expect(multiRoundHistory).toContainEqual({
      role: "user",
      summary: "检查结果（仅用户标记，未包含读数）：用户标记：发现异常｜连接器",
    });
    expect(multiRoundHistory.some((turn) => turn.summary.includes("符合正常参考｜指示灯"))).toBe(false);

    const report = exportDiagnosisToMarkdown(diagnosis, undefined, round1Obs);
    expect(report).toContain("## 已记录的检查结果\n- 用户标记：发现异常｜连接器");
    expect(report).not.toContain("用户标记：符合正常参考");
    expect(exportDiagnosisToMarkdown(diagnosis)).not.toContain("## 已记录的检查结果");
  });

  it("blocks only steps after an abnormal step and never deadlocks when re-checking an earlier step", () => {
    // 正常状态下允许直接记录任意后续步骤，不锁死为预览态
    const jumpAhead = resolveGuidedStepView(diagnosis.steps, [], "2");
    expect(jumpAhead.blockedByAbnormal).toBe(false);
    expect(jumpAhead.canRecord).toBe(true);
    expect(jumpAhead.returnActionLabel).toBe("回到当前排查");

    // 第 1 步正常、第 2 步异常
    const withAbnormal = updateStepObservation(
      updateStepObservation([], "0", "normal"),
      "1",
      "abnormal",
    );

    // 第 3 步（位于异常步骤之后）被阻断只可查看
    const afterAbnormal = resolveGuidedStepView(diagnosis.steps, withAbnormal, "2");
    expect(afterAbnormal.blockedByAbnormal).toBe(true);
    expect(afterAbnormal.canRecord).toBe(false);
    expect(afterAbnormal.returnActionLabel).toBe("回到异常步骤");

    // 第 1 步（位于异常步骤之前）不被阻断；点击重新检查清空后仍可重新标记，绝不死锁
    const beforeAbnormal = resolveGuidedStepView(diagnosis.steps, withAbnormal, "0");
    expect(beforeAbnormal.blockedByAbnormal).toBe(false);
    expect(beforeAbnormal.canRecord).toBe(true);
    expect(beforeAbnormal.returnActionLabel).toBe("回到异常步骤");

    const clearedEarlier = updateStepObservation(withAbnormal, "0", null);
    const recheckEarlier = resolveGuidedStepView(diagnosis.steps, clearedEarlier, "0");
    expect(recheckEarlier.result).toBeUndefined();
    expect(recheckEarlier.blockedByAbnormal).toBe(false);
    expect(recheckEarlier.canRecord).toBe(true);
    expect(recheckEarlier.returnActionLabel).toBe("回到异常步骤");
  });

  it("uses '回到结果汇总' when reviewing a step after all steps are recorded normal, and binds dynamic heading id", () => {
    const allNormal = diagnosis.steps.reduce(
      (acc, step) => updateStepObservation(acc, step.id, "normal"),
      updateStepObservation([], "0", "normal"),
    );
    const summaryView = resolveGuidedStepView(diagnosis.steps, allNormal, null);
    expect(summaryView.suggestedIndex).toBe(-1);
    expect(summaryView.step).toBeUndefined();

    const reviewView = resolveGuidedStepView(diagnosis.steps, allNormal, "1");
    expect(reviewView.blockedByAbnormal).toBe(false);
    expect(reviewView.canRecord).toBe(true);
    expect(reviewView.returnActionLabel).toBe("回到结果汇总");

    const html = renderToStaticMarkup(
      createElement(DiagnosisSteps, {
        steps: diagnosis.steps,
        observations: allNormal,
        onObserve: () => {},
      }),
    );
    const sectionMatch = html.match(/aria-labelledby="([^"]+)"/);
    const headingMatch = html.match(/<h4[^>]*id="([^"]+)"/);
    expect(sectionMatch?.[1]).toBeTruthy();
    expect(sectionMatch?.[1]).toBe(headingMatch?.[1]);
    expect(sectionMatch?.[1]).not.toBe("guided-step-heading");
    expect(html).toContain("本轮可做的检查已记录");
  });
});
