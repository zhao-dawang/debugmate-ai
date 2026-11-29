"use client";

import { useState } from "react";
import { ArrowRight, HelpCircle, Loader2, SkipForward } from "lucide-react";
import { buildClarificationAnswers } from "@/lib/conversation";
import type { ClarificationAnswer, ClarifyResponse } from "@/lib/schemas";

interface ClarifyCardProps {
  clarify: ClarifyResponse;
  isDemo: boolean;
  loading: boolean;
  onSubmitAnswers: (answers: ClarificationAnswer[]) => void;
  onSkip: () => void;
}

export function ClarifyCard({
  clarify,
  isDemo,
  loading,
  onSubmitAnswers,
  onSkip,
}: ClarifyCardProps) {
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [customTexts, setCustomTexts] = useState<Record<string, string>>({});

  function getAnswerFor(id: string): string {
    const custom = (customTexts[id] ?? "").trim();
    if (custom.length > 0) return custom;
    return (selectedOptions[id] ?? "").trim();
  }

  const hasAnyAnswer = clarify.questions.some((q) => getAnswerFor(q.id).length > 0);

  function handleSubmit() {
    const answerById: Record<string, string> = {};
    for (const q of clarify.questions) {
      answerById[q.id] = getAnswerFor(q.id);
    }
    onSubmitAnswers(buildClarificationAnswers(clarify.questions, answerById));
  }

  return (
    <section className="studio-card rounded-2xl p-4 sm:rounded-3xl sm:p-7">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
            <HelpCircle className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              先确认两个关键细节，排查更精准
            </h2>
            <p className="text-xs text-slate-500">
              最多只追问这 1 轮，也可直接跳过生成排查清单
            </p>
          </div>
        </div>
        {isDemo && (
          <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
            示例演示数据
          </span>
        )}
      </div>

      <p className="mb-5 rounded-2xl border border-blue-100 bg-blue-50/60 px-4 py-3 text-sm leading-relaxed text-blue-950">
        {clarify.briefUnderstanding}
      </p>

      <div className="space-y-3.5">
        {clarify.questions.map((q, index) => {
          const picked = selectedOptions[q.id] ?? "";
          const custom = customTexts[q.id] ?? "";

          return (
            <div
              key={q.id}
              className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 sm:p-4"
            >
              <p className="mb-2.5 text-sm font-semibold text-slate-900">
                {index + 1}. {q.question}
              </p>
              <div className="mb-2.5 flex flex-wrap gap-2">
                {q.options.map((opt) => {
                  const isActive = picked === opt && custom.trim().length === 0;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        setSelectedOptions((prev) => ({ ...prev, [q.id]: opt }));
                        setCustomTexts((prev) => ({ ...prev, [q.id]: "" }));
                      }}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                        isActive
                          ? "border-blue-600 bg-blue-600 text-white shadow-xs"
                          : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:text-blue-700"
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                maxLength={500}
                value={custom}
                onChange={(e) => {
                  const val = e.target.value;
                  setCustomTexts((prev) => ({ ...prev, [q.id]: val }));
                  if (val.trim().length > 0) {
                    setSelectedOptions((prev) => ({ ...prev, [q.id]: "" }));
                  }
                }}
                placeholder="其他情况（直接在这里自己填，完全不设限）"
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-base text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 focus:outline-none sm:text-xs"
              />
            </div>
          );
        })}
      </div>

      <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
        <button
          type="button"
          disabled={loading || !hasAnyAnswer}
          onClick={handleSubmit}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm shadow-blue-600/20 transition hover:from-blue-700 hover:to-indigo-700 disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-300 disabled:shadow-none sm:w-auto sm:flex-1"
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>生成排查清单中…</span>
            </>
          ) : (
            <>
              <span>提交补充，生成排查清单</span>
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>

        <button
          type="button"
          disabled={loading}
          onClick={onSkip}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 sm:w-auto"
        >
          <SkipForward className="h-3.5 w-3.5" />
          <span>跳过追问，直接给排查建议</span>
        </button>
      </div>
    </section>
  );
}
