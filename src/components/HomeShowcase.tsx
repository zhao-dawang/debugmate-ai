"use client";

import { ArrowRight, Cable, CircuitBoard, RadioTower, Zap } from "lucide-react";
import { HARDWARE_GUIDES, type HardwareGuide } from "@/lib/knowledge";

const icons = [Zap, CircuitBoard, Cable, RadioTower];

interface HomeShowcaseProps {
  onStartFromGuide: (guide: HardwareGuide) => void;
  onOpenKnowledge: () => void;
}

export function HomeShowcase({
  onStartFromGuide,
  onOpenKnowledge,
}: HomeShowcaseProps) {
  const featuredGuides = HARDWARE_GUIDES.slice(0, 4);

  return (
    <section className="mx-auto mt-10 max-w-4xl sm:mt-14">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="text-sm font-bold text-slate-700">常见故障速查</h2>
        <button
          type="button"
          onClick={onOpenKnowledge}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 transition hover:text-blue-600"
        >
          <span>全部百科 ({HARDWARE_GUIDES.length})</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {featuredGuides.map((guide, index) => {
          const Icon = icons[index] ?? CircuitBoard;
          return (
            <button
              key={guide.id}
              type="button"
              onClick={() => onStartFromGuide(guide)}
              className="fault-card studio-card group flex flex-col justify-between rounded-2xl p-4 text-left transition hover:border-blue-300 hover:bg-white"
            >
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                      index % 2 === 1
                        ? "bg-[#e0f7f6] text-[#086e72]"
                        : "bg-[#eaf2ff] text-[#1e55c5]"
                    }`}
                  >
                    <Icon aria-hidden="true" size={18} />
                    <span>{guide.category}</span>
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      guide.severity === "高危"
                        ? "bg-rose-50 text-rose-600"
                        : guide.severity === "高频"
                          ? "bg-amber-50 text-amber-700"
                          : "bg-indigo-50 text-indigo-600"
                    }`}
                  >
                    {guide.severity}
                  </span>
                </div>
                <h3 className="text-base leading-snug font-bold text-[#10274c] transition group-hover:text-blue-600">
                  {guide.title}
                </h3>
                <p className="mt-1 line-clamp-1 text-[13px] text-slate-500">
                  {guide.summary}
                </p>
              </div>

              <div className="mt-3 flex items-center justify-end text-xs font-semibold text-[#245ccc] transition group-hover:text-blue-700">
                <span>一键排查</span>
                <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
