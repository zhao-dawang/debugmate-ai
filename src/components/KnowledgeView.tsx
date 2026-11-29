"use client";

import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Search,
} from "lucide-react";
import {
  HARDWARE_GUIDES,
  KNOWLEDGE_CATEGORIES,
  filterHardwareGuides,
  type HardwareGuide,
  type KnowledgeCategory,
} from "@/lib/knowledge";

interface KnowledgeViewProps {
  onStartFromGuide: (guide: HardwareGuide) => void;
}

export function KnowledgeView({ onStartFromGuide }: KnowledgeViewProps) {
  const [category, setCategory] = useState<KnowledgeCategory>("全部");
  const [keyword, setKeyword] = useState("");

  const guides = filterHardwareGuides(HARDWARE_GUIDES, category, keyword);

  return (
    <section className="mx-auto max-w-6xl px-3.5 pt-6 sm:px-6 sm:pt-10">
      <div className="mb-5 flex flex-col justify-between gap-3.5 sm:mb-8 sm:gap-4 md:flex-row md:items-end">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            硬件故障百科
          </h1>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            高频硬件故障速查，点右下角可直接带入 AI 排查
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索芯片、串口、发烫、步进电机…"
            className="w-full rounded-full border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-base text-slate-900 shadow-2xs placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 focus:outline-none sm:text-sm"
          />
        </div>
      </div>

      {/* 分类胶囊筛选 */}
      <div className="mb-5 flex flex-wrap gap-1.5 sm:mb-6 sm:gap-2">
        {KNOWLEDGE_CATEGORIES.map((cat) => {
          const active = category === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition sm:px-4 ${
                active
                  ? "bg-slate-900 text-white shadow-xs"
                  : "border border-slate-200 bg-white text-slate-600 hover:border-blue-300 hover:text-blue-700"
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {guides.length === 0 ? (
        <div className="studio-card rounded-3xl p-12 text-center">
          <p className="text-base font-bold text-slate-800">
            暂未找到匹配的百科条目
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            可以换个关键词试试，或直接回首页用大白话向 AI 描述你的冷门故障！
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 md:gap-5">
          {guides.map((guide) => (
            <article
              key={guide.id}
              className="studio-card flex flex-col justify-between rounded-2xl p-4 transition hover:border-blue-300 sm:rounded-3xl sm:p-6"
            >
              <div>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600">
                    {guide.category}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      guide.severity === "高危"
                        ? "bg-rose-50 text-rose-700"
                        : guide.severity === "高频"
                          ? "bg-amber-50 text-amber-800"
                          : "bg-indigo-50 text-indigo-700"
                    }`}
                  >
                    {guide.severity}
                  </span>
                </div>

                <h2 className="text-lg font-bold text-slate-900">
                  {guide.title}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500 sm:text-sm">
                  {guide.summary}
                </p>

                <div className="mt-4 rounded-2xl border border-amber-200/80 bg-amber-50/75 p-3.5 text-xs leading-relaxed text-amber-950">
                  <div className="mb-1 flex items-center gap-1.5 font-bold text-amber-900">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                    <span>第一反应安全动作</span>
                  </div>
                  <p>{guide.safetyFirst}</p>
                </div>

                <ul className="mt-4 space-y-2">
                  {guide.quickChecks.map((check, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2 text-xs leading-relaxed text-slate-700"
                    >
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>{check}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-3.5 sm:mt-5 sm:pt-4">
                <div className="flex flex-wrap gap-1.5">
                  {guide.tags.slice(0, 2).map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-500"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => onStartFromGuide(guide)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-bold text-white transition hover:bg-blue-600"
                >
                  <span>用 AI 排查我的板子</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
