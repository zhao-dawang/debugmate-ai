import type { StepObservation, TroubleshootStep } from "./schemas";

export type StepOutcome = StepObservation["outcome"];

export const observationLabels: Record<StepOutcome, string> = {
  normal: "符合正常参考",
  abnormal: "发现异常",
};

export function updateStepObservation(
  observations: StepObservation[],
  stepId: string,
  outcome: StepOutcome | null,
): StepObservation[] {
  const otherSteps = observations.filter((entry) => entry.stepId !== stepId);
  return outcome ? [...otherSteps, { stepId, outcome }] : otherSteps;
}

export function getStepProgress(steps: TroubleshootStep[], observations: StepObservation[]) {
  const outcomes = new Map(observations.map(({ stepId, outcome }) => [stepId, outcome]));
  const stepStates = steps.map((step) => outcomes.get(step.id));

  return {
    stepStates,
    recorded: stepStates.filter(Boolean).length,
    abnormalIndex: stepStates.indexOf("abnormal"),
    pendingIndex: stepStates.indexOf(undefined),
  };
}

export interface GuidedStepView {
  stepStates: Array<StepOutcome | undefined>;
  recorded: number;
  abnormalIndex: number;
  pendingIndex: number;
  suggestedIndex: number;
  activeIndex: number;
  step: TroubleshootStep | undefined;
  result: StepOutcome | undefined;
  blockedByAbnormal: boolean;
  canRecord: boolean;
  returnActionLabel: string | null;
}

export function resolveGuidedStepView(
  steps: TroubleshootStep[],
  observations: StepObservation[],
  selectedId: string | null,
): GuidedStepView {
  const { stepStates, recorded, abnormalIndex, pendingIndex } = getStepProgress(
    steps,
    observations,
  );
  const suggestedIndex = abnormalIndex >= 0 ? abnormalIndex : pendingIndex;
  const selectedIndex =
    selectedId === null ? -1 : steps.findIndex((item) => item.id === selectedId);
  const activeIndex = selectedIndex >= 0 ? selectedIndex : suggestedIndex;
  const step = activeIndex >= 0 ? steps[activeIndex] : undefined;
  const result = activeIndex >= 0 ? stepStates[activeIndex] : undefined;
  const blockedByAbnormal = abnormalIndex >= 0 && activeIndex > abnormalIndex;
  const canRecord = Boolean(step) && !blockedByAbnormal;

  let returnActionLabel: string | null = null;
  if (step && activeIndex !== suggestedIndex) {
    if (abnormalIndex >= 0) {
      returnActionLabel = "回到异常步骤";
    } else if (suggestedIndex < 0) {
      returnActionLabel = "回到结果汇总";
    } else {
      returnActionLabel = "回到当前排查";
    }
  }

  return {
    stepStates,
    recorded,
    abnormalIndex,
    pendingIndex,
    suggestedIndex,
    activeIndex,
    step,
    result,
    blockedByAbnormal,
    canRecord,
    returnActionLabel,
  };
}

export function describeStepObservations(steps: TroubleshootStep[], observations: StepObservation[]): string[] {
  const { stepStates } = getStepProgress(steps, observations);
  return steps.flatMap((step, index) => {
    const outcome = stepStates[index];
    return outcome ? [`用户标记：${observationLabels[outcome]}｜${step.title}`.slice(0, 200)] : [];
  });
}
