"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Cpu, Loader2 } from "lucide-react";

const STAGES = [
  "读取故障现象与现场照片要点",
  "结合你勾选的工作台工具与安全规范推理",
  "校验结构化 JSON 排查清单与参考值",
];

export function DiagnosisSkeleton() {
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => {
      setElapsedMs(Date.now() - start);
    }, 100);
    return () => clearInterval(timer);
  }, []);

  const activeStage = elapsedMs < 1500 ? 0 : elapsedMs < 4000 ? 1 : 2;
  const seconds = (elapsedMs / 1000).toFixed(1);

  return (
    <section className="studio-card rounded-3xl p-6 sm:p-7" aria-live="polite">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
            <Cpu className="h-5 w-5 animate-pulse" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              AI 硬件老师傅正在分析故障…
            </h2>
            <p className="text-xs text-slate-500">
              正在生成安全提醒、概率排序与可勾选实操步骤
            </p>
          </div>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-600">
          {seconds}s
        </span>
      </div>

      <div className="mb-6 space-y-2.5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
        {STAGES.map((label, idx) => {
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

      {/* 优雅的骨架屏占位，预告卡片结构 */}
      <div className="space-y-4">
        <div className="h-16 w-full rounded-2xl studio-shimmer" />
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="h-24 rounded-2xl studio-shimmer" />
          <div className="h-24 rounded-2xl studio-shimmer" />
        </div>
        <div className="h-28 w-full rounded-2xl studio-shimmer" />
      </div>
    </section>
  );
}
