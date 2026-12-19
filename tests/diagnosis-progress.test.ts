import { describe, expect, it } from "vitest";
import { buildFollowUpHistory } from "@/lib/conversation";
import { describeStepObservations, getStepProgress, updateStepObservation } from "@/lib/diagnosis-progress";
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

  it("carries the user's actual labels into history and report without filling in unrecorded steps or readings", () => {
    const observations = updateStepObservation([], "0", "abnormal");
    const history = buildFollowUpHistory([{ userFeedback: "测试练习板", diagnosis, observations }]);
    expect(history.at(-1)).toEqual({
      role: "user", summary: "检查结果（仅用户标记，未包含读数）：用户标记：发现异常｜连接器",
    });
    const report = exportDiagnosisToMarkdown(diagnosis, undefined, observations);
    expect(report).toContain("## 已记录的检查结果\n- 用户标记：发现异常｜连接器");
    expect(report).not.toContain("用户标记：符合正常参考");
    expect(exportDiagnosisToMarkdown(diagnosis)).not.toContain("## 已记录的检查结果");
  });
});
