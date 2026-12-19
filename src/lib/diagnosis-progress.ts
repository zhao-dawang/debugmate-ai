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

export function describeStepObservations(steps: TroubleshootStep[], observations: StepObservation[]): string[] {
  const { stepStates } = getStepProgress(steps, observations);
  return steps.flatMap((step, index) => {
    const outcome = stepStates[index];
    return outcome ? [`用户标记：${observationLabels[outcome]}｜${step.title}`.slice(0, 200)] : [];
  });
}
