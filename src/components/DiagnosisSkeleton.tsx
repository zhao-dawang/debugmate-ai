"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Cpu,
  Loader2,
  Zap,
} from "lucide-react";
import type { SpeedMode } from "@/lib/schemas";

export interface StreamProgressState {
  stage: "connecting" | "thinking" | "generating";
  stageLabel: string;
  thinkingText: string;
  partialSummary?: string;
  partialSafetyAlert?: string;
  receivedChars: number;
}

interface DiagnosisSkeletonProps {
  speedMode: SpeedMode;
  streamState?: StreamProgressState | null;
}

const FAST_STAGES = [
  "直连大模型并关闭冗余思考（极速模式）",
  "匹配手头工具与安全提醒并流式生成",
  "校验结构化排查清单",
];

const DEEP_STAGES = [
  "连接大模型并启动深度推理链",
  "推演电路故障根因与排查优先级",
  "输出并校验结构化排查清单",
];

export function DiagnosisSkeleton({
  speedMode,
  streamState,
}: DiagnosisSkeletonProps) {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => {
      setElapsedMs(Date.now() - start);
    }, 100);
    return () => clearInterval(timer);
  }, []);

  const stages = speedMode === "deep" ? DEEP_STAGES : FAST_STAGES;
  const activeStage = streamState
    ? streamState.stage === "connecting"
      ? 0
      : streamState.stage === "thinking"
        ? 1
        : 2
    : elapsedMs < 1200
      ? 0
      : elapsedMs < 3500
        ? 1
        : 2;

  const seconds = (elapsedMs / 1000).toFixed(1);

  return (
    <section className="studio-card rounded-2xl p-4 sm:rounded-3xl sm:p-7" aria-live="polite">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
            <Cpu className="h-5 w-5 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-slate-900">
                {streamState?.partialSummary || "AI 硬件老师傅正在分析故障…"}
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  speedMode === "deep"
                    ? "bg-indigo-50 text-indigo-700"
                    : "bg-blue-50 text-blue-700"
                }`}
              >
                {speedMode === "deep" ? (
                  <>
                    <Brain className="h-3 w-3" />
                    深度模式
                  </>
                ) : (
                  <>
                    <Zap className="h-3 w-3" />
                    极速模式
                  </>
                )}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              {streamState?.stageLabel || "正在生成安全提醒、概率排序与可勾选实操步骤"}
              {streamState && streamState.receivedChars > 0
                ? ` · 已流式接收 ${streamState.receivedChars} 字`
                : ""}
            </p>
          </div>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-600">
          {seconds}s
        </span>
      </div>

      {/* 流式提前解析出的电气安全提醒：~1秒即可抢先看到！ */}
      {streamState?.partialSafetyAlert && (
        <div className="mb-5 rounded-2xl border border-amber-200/90 border-l-4 border-l-amber-500 bg-gradient-to-r from-amber-50/90 to-orange-50/40 p-4">
          <div className="mb-1 flex items-center gap-1.5 text-xs font-bold text-amber-950">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <span>抢先推送 · 安全提醒</span>
          </div>
          <p className="text-xs leading-relaxed text-amber-950/90 sm:text-sm">
            {streamState.partialSafetyAlert}
          </p>
        </div>
      )}

      {/* 深度模式实时推理思路预览 */}
      {streamState?.thinkingText && (
        <div className="mb-5 rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-3.5">
          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-indigo-800">
            <Brain className="h-3.5 w-3.5" />
            <span>实时推理思路</span>
          </div>
          <p className="max-h-28 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-indigo-950/80">
            {streamState.thinkingText.slice(-450)}
          </p>
        </div>
      )}

      <div className="mb-5 space-y-2 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
        {stages.map((label, idx) => {
          const done = idx < activeStage;
          const current = idx === activeStage;
          return (
            <div key={label} className="flex items-center gap-2.5 text-xs">
              {done ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              ) : current ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-600" />
              ) : (
                <span className="h-4 w-4 shrink-0 rounded-full border border-slate-300 bg-white" />
              )}
              <span
                className={
                  done
                    ? "font-medium text-emerald-800"
                    : current
                      ? "font-bold text-blue-700"
                      : "text-slate-400"
                }
              >
                {label}
              </span>
            </div>
          );
        })}
      </div>

      {/* 轻量骨架占位 */}
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="h-20 rounded-2xl studio-shimmer" />
          <div className="h-20 rounded-2xl studio-shimmer" />
        </div>
        <div className="h-24 w-full rounded-2xl studio-shimmer" />
      </div>
    </section>
  );
}
