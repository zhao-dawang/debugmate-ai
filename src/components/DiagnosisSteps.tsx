"use client";

import { useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronRight, Wrench } from "lucide-react";
import { getStepProgress, observationLabels, type StepOutcome } from "@/lib/diagnosis-progress";
import type { StepObservation, TroubleshootStep } from "@/lib/schemas";

interface Props {
  steps: TroubleshootStep[];
  observations: StepObservation[];
  onObserve: (stepId: string, outcome: StepOutcome | null) => void;
}

export function DiagnosisSteps({ steps, observations, onObserve }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { stepStates, recorded, abnormalIndex, pendingIndex } = getStepProgress(steps, observations);
  const suggestedIndex = abnormalIndex >= 0 ? abnormalIndex : pendingIndex;
  const selectedIndex = steps.findIndex((step) => step.id === selectedId);
  const activeIndex = selectedIndex >= 0 ? selectedIndex : suggestedIndex;
  const step = steps[activeIndex];
  const result = stepStates[activeIndex];
  const isPreview = activeIndex !== suggestedIndex && !result;

  function focusGuide() {
    requestAnimationFrame(() => {
      const heading = headingRef.current;
      if (!heading) return;
      heading.focus({ preventScroll: true });
      const top = heading.getBoundingClientRect().top;
      if (top < 105 || top > window.innerHeight) heading.scrollIntoView({ block: "center" });
    });
  }

  function record(outcome: StepOutcome | null) {
    if (!step || isPreview) return;
    onObserve(step.id, outcome);
    setSelectedId(null);
    focusGuide();
  }

  return (
    <section aria-labelledby="guided-step-heading" className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
        <h3 className="font-bold">逐步排查</h3>
        <p role="status">已记录 {recorded}/{steps.length} 步</p>
      </div>
      <progress aria-label="已记录排查步骤" max={steps.length} value={recorded} className="block h-1 w-full accent-blue-600" />

      <div className={`min-w-0 rounded-2xl border p-3.5 sm:p-5 ${abnormalIndex >= 0 ? "border-amber-300 bg-amber-50/40" : "border-blue-200 bg-blue-50/35"}`}>
        {abnormalIndex >= 0 && activeIndex !== abnormalIndex && (
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-amber-900">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            先处理第 {abnormalIndex + 1} 步的异常，后续步骤只可查看。
          </p>
        )}
        {step ? (
          <>
            <p className="text-xs font-bold text-blue-900">
              {activeIndex === abnormalIndex ? "先处理异常" : result ? "回看已记录" : isPreview ? "预览步骤" : "下一步"} · 第 {activeIndex + 1} 步
            </p>
            <h4 id="guided-step-heading" ref={headingRef} tabIndex={-1} className="mt-1 break-words text-base font-bold text-slate-950 outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
              {step.title}
            </h4>
            <p className="mt-1.5 flex items-center gap-1.5 break-words text-xs font-semibold text-slate-700">
              <Wrench className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0">工具：{step.toolNeeded}</span>
            </p>
            <p className="mt-2 break-words text-sm leading-relaxed text-slate-800">
              {result === "abnormal" ? <><strong>先按这条处理：</strong>{step.ifAbnormal}</> : step.instruction}
            </p>
            <div className="mt-3 grid gap-2 text-xs leading-relaxed sm:grid-cols-2 sm:text-sm">
              <p className="break-words rounded-xl bg-white px-3 py-2 text-emerald-950">
                <strong className="block">正常参考</strong>{step.expectedNormal}
              </p>
              <p className={`break-words rounded-xl bg-white px-3 py-2 ${result === "abnormal" ? "text-slate-700" : "text-rose-950"}`}>
                <strong className="block">{result === "abnormal" ? "原检查方法" : "如果异常"}</strong>
                {result === "abnormal" ? step.instruction : step.ifAbnormal}
              </p>
            </div>
            {result ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold">你的记录：{observationLabels[result]}</span>
                <button type="button" onClick={() => record(null)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold hover:border-blue-500">重新检查</button>
                {activeIndex !== suggestedIndex && (
                  <button type="button" onClick={() => { setSelectedId(null); focusGuide(); }} className="rounded-lg px-3 py-2 font-semibold text-blue-800 underline">回到当前排查</button>
                )}
              </div>
            ) : isPreview ? (
              <button type="button" onClick={() => { setSelectedId(null); focusGuide(); }} className="mt-2 rounded-lg px-1 py-2 text-xs font-semibold text-blue-800 underline">
                {abnormalIndex >= 0 ? "回到异常步骤" : "先做当前步骤"}
              </button>
            ) : (
              <div className="mt-3 space-y-2">
                <div className="flex flex-wrap gap-2 text-xs font-bold">
                  <button type="button" onClick={() => record("normal")} className="rounded-lg bg-blue-700 px-3 py-2.5 text-white hover:bg-blue-800">符合正常参考</button>
                  <button type="button" onClick={() => record("abnormal")} className="rounded-lg border border-rose-300 bg-white px-3 py-2.5 text-rose-800 hover:bg-rose-50">发现异常</button>
                </div>
                <p className="text-xs text-slate-600">拿不准就先别标记，在下方写实际看到的现象。</p>
              </div>
            )}
          </>
        ) : (
          <>
            <h4 id="guided-step-heading" ref={headingRef} tabIndex={-1} className="flex items-center gap-1.5 font-bold text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" /> 本轮可做的检查已记录
            </h4>
            <p className="mt-1 text-xs text-slate-700">这不代表故障已排除。你可以回看记录，或在下方补充实测现象。</p>
          </>
        )}
      </div>

      <ol aria-label="全部排查步骤" className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {steps.map((item, index) => (
          <li key={item.id}>
            <button
              type="button"
              aria-current={activeIndex === index ? "step" : undefined}
              onClick={() => { setSelectedId(item.id); focusGuide(); }}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
            >
              <span className="font-mono">{index + 1}.</span>
              <span className="min-w-0 flex-1 break-words font-semibold">{item.title}</span>
              <span className={`shrink-0 ${stepStates[index] === "abnormal" ? "font-bold text-rose-800" : "text-slate-600"}`}>
                {stepStates[index] ? observationLabels[stepStates[index]] : index === suggestedIndex ? "当前" : "未记录"}
              </span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
