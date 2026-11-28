"use client";

import {
  ArrowRight,
  Cable,
  CheckCircle2,
  Cog,
  Flame,
  ShieldCheck,
  Sparkles,
  Wrench,
} from "lucide-react";
import { DEMO_CASES, type DemoCase } from "@/lib/presets";

interface EmptyWorkbenchProps {
  onFillDemoCase: (demoCase: DemoCase) => void;
  onRunDemoCase: (demoCase: DemoCase) => void;
}

function getCaseVisual(id: string) {
  if (id === "power-hot") {
    return {
      icon: Flame,
      badgeBg: "bg-rose-50 text-rose-600 border-rose-200/80",
      subtitle: "电源短路 · 稳压芯片发烫",
    };
  }
  if (id === "uart-silent") {
    return {
      icon: Cable,
      badgeBg: "bg-blue-50 text-blue-600 border-blue-200/80",
      subtitle: "串口通信 · TX/RX 与共地核查",
    };
  }
  return {
    icon: Cog,
    badgeBg: "bg-indigo-50 text-indigo-600 border-indigo-200/80",
    subtitle: "外设驱动 · 步进电机线圈排查",
  };
}

export function EmptyWorkbench({
  onFillDemoCase,
  onRunDemoCase,
}: EmptyWorkbenchProps) {
  return (
    <section className="studio-card rounded-3xl p-6 sm:p-7">
      <div className="mb-6">
        <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-blue-200/80 bg-blue-50/80 px-3 py-1 text-xs font-semibold text-blue-700">
          <Sparkles className="h-3.5 w-3.5" />
          <span>不是普通聊天框，而是结构化硬件排错工作台</span>
        </div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900">
          像资深硬件老师傅一样，陪你一步步定位故障
        </h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
          在左侧用大白话写下板子异常或粘贴现场照片，或直接点下方真实调试场景一键体验。
        </p>
      </div>

      {/* 3 步工作原理微流程 */}
      <div className="mb-6 grid gap-2.5 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-amber-700">
            <ShieldCheck className="h-4 w-4" />
            <span>1. 安全优先</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            先提示断电测短路、防反接与防烧板要点，绝不盲目上电。
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-blue-700">
            <Wrench className="h-4 w-4" />
            <span>2. 严守手头工具</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            只基于你勾选的仪器出步骤，不确定引脚提醒核对官方手册。
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
          <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            <span>3. 勾选追问沉淀</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            做完一步勾一步，汇报实测电压继续收窄范围，一键存入经验本。
          </p>
        </div>
      </div>

      {/* 3 张精致可点案例卡片 */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-xs font-bold tracking-wide text-slate-500 uppercase">
            快速体验典型硬件故障
          </h3>
          <span className="text-xs text-slate-400">点卡片填入 · 点右侧按钮直接开跑</span>
        </div>

        <div className="space-y-2.5">
          {DEMO_CASES.map((demoCase) => {
            const visual = getCaseVisual(demoCase.id);
            const Icon = visual.icon;
            return (
              <div
                key={demoCase.id}
                onClick={() => onFillDemoCase(demoCase)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onFillDemoCase(demoCase);
                  }
                }}
                className="group flex cursor-pointer flex-col justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 transition hover:border-blue-300 hover:bg-blue-50/30 hover:shadow-sm sm:flex-row sm:items-center"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${visual.badgeBg}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-slate-900 group-hover:text-blue-700">
                        {demoCase.label}
                      </span>
                      <span className="text-[11px] font-medium text-slate-400">
                        {visual.subtitle}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">
                      {demoCase.description}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRunDemoCase(demoCase);
                  }}
                  className="inline-flex shrink-0 items-center justify-center gap-1 rounded-xl border border-blue-200 bg-blue-50/80 px-3 py-2 text-xs font-bold text-blue-700 transition hover:border-blue-600 hover:bg-blue-600 hover:text-white"
                >
                  <span>立即诊断</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
