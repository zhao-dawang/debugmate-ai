"use client";

import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Search,
  Trash2,
} from "lucide-react";
import { copyTextToClipboard } from "@/lib/clipboard";
import { exportEntryToMarkdown, filterLogbookEntries } from "@/lib/logbook";
import { observationLabels } from "@/lib/diagnosis-progress";
import type { LogbookEntry } from "@/lib/schemas";

interface LogbookViewProps {
  entries: LogbookEntry[];
  onUpdateNote: (id: string, resolutionNote: string) => boolean;
  onDelete: (id: string) => boolean;
  onGoDiagnose: () => void;
  onCopyFeedback?: (ok: boolean) => void;
}

function formatCreatedAt(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return iso.slice(0, 16).replace("T", " ");
  }
  return parsed.toLocaleString("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function LogbookView({
  entries,
  onUpdateNote,
  onDelete,
  onGoDiagnose,
  onCopyFeedback,
}: LogbookViewProps) {
  const [keyword, setKeyword] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = filterLogbookEntries(entries, keyword);

  function handleToggleExpand(entryId: string) {
    const nextExpanded = expandedId === entryId ? null : entryId;
    setExpandedId(nextExpanded);
    if (editingId !== null && editingId !== nextExpanded) {
      setEditingId(null);
    }
  }

  async function handleCopy(entry: LogbookEntry) {
    const md = exportEntryToMarkdown(entry);
    const ok = await copyTextToClipboard(md);
    if (ok) {
      setCopiedId(entry.id);
      setTimeout(() => setCopiedId((curr) => (curr === entry.id ? null : curr)), 2000);
    }
    onCopyFeedback?.(ok);
  }

  return (
    <section className="mx-auto max-w-5xl px-3.5 pt-6 sm:px-6 sm:pt-10">
      <div className="mb-5 flex flex-col justify-between gap-3.5 sm:mb-8 sm:gap-4 md:flex-row md:items-end">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            我的调试经验本（{entries.length}）
          </h1>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            保存在当前浏览器本地，支持关键词检索与导出 Markdown
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索标题、故障现象、芯片或解决备注…"
            className="w-full rounded-full border border-slate-200 bg-white py-2.5 pr-4 pl-10 text-base text-slate-900 shadow-2xs placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 focus:outline-none sm:text-sm"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="studio-card rounded-2xl p-7 text-center sm:rounded-3xl sm:p-12">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
            <BookOpen className="h-6 w-6" />
          </div>
          <p className="text-base font-bold text-slate-800">
            {entries.length === 0
              ? "经验本里还没有保存过记录"
              : "没有找到匹配的调试记录"}
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
            {entries.length === 0
              ? "去首页或工作台完成一次智能诊断后，在排查报告卡片内点击「存进经验本」，就能把排查步骤和最终修好的原因沉淀在这里。"
              : "换个关键词搜搜看吧。"}
          </p>
          {entries.length === 0 && (
            <button
              type="button"
              onClick={onGoDiagnose}
              className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-blue-600"
            >
              <span>去开始第一次智能排查</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((entry) => {
            const expanded = expandedId === entry.id;
            const editing = editingId === entry.id;
            const dateLabel = formatCreatedAt(entry.createdAt);

            return (
              <article
                key={entry.id}
                className="studio-card rounded-2xl p-4 transition hover:border-slate-300 sm:rounded-3xl sm:p-6"
              >
                <div className="flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => handleToggleExpand(entry.id)}
                    className="flex-1 text-left"
                  >
                    <h2 className="text-base font-bold text-slate-900 hover:text-blue-700 sm:text-lg">
                      {entry.title}
                    </h2>
                    <p className="mt-1 font-mono text-xs text-slate-400">
                      {dateLabel}
                      {entry.hadImages ? " · 曾附现场图" : ""}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleExpand(entry.id)}
                    aria-label={expanded ? "收起详情" : "展开详情"}
                    className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    {expanded ? (
                      <ChevronUp className="h-5 w-5" />
                    ) : (
                      <ChevronDown className="h-5 w-5" />
                    )}
                  </button>
                </div>

                {entry.resolutionNote && !editing && (
                  <p className="mt-3 rounded-2xl bg-emerald-50/80 px-4 py-2.5 text-xs leading-relaxed text-emerald-950 sm:text-sm">
                    <span className="font-bold text-emerald-800">最终解决备注：</span>
                    {entry.resolutionNote}
                  </p>
                )}

                {expanded && (
                  <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 text-xs text-slate-700 sm:text-sm">
                    <div>
                      <span className="font-bold text-slate-900">原始故障描述：</span>
                      <span>{entry.faultInput.description || "（仅上传图片）"}</span>
                    </div>
                    <div>
                      <span className="font-bold text-amber-900">安全提醒：</span>
                      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-amber-900">
                        {entry.diagnosis.safetyAlerts.map((a, i) => (
                          <li key={i}>{a}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <span className="font-bold text-slate-900">排查步骤：</span>
                      <ol className="mt-1 list-decimal space-y-1.5 pl-5">
                          {entry.diagnosis.steps.map((step) => {
                            const result = entry.observations?.find(({ stepId }) => stepId === step.id);
                            return (
                              <li key={step.id}>
                                <span className="font-semibold">{step.title}</span>（{step.toolNeeded}）— {step.instruction}
                                {result && <span className="ml-1 font-semibold">记录：{observationLabels[result.outcome]}</span>}
                              </li>
                            );
                          })}
                      </ol>
                    </div>

                    {editing ? (
                      <div className="space-y-2 rounded-2xl bg-slate-50 p-3.5">
                        <textarea
                          rows={2}
                          maxLength={2000}
                          value={draftNote}
                          onChange={(e) => setDraftNote(e.target.value)}
                          placeholder="写下最终怎么修好的…"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-base focus:border-blue-500 focus:outline-none sm:text-sm"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs text-slate-600"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (onUpdateNote(entry.id, draftNote.trim())) setEditingId(null);
                            }}
                            className="rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            保存备注
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(entry.id);
                          setDraftNote(entry.resolutionNote);
                        }}
                        className="text-xs font-bold text-blue-600 hover:underline"
                      >
                        {entry.resolutionNote ? "编辑解决备注" : "+ 补充最终解决备注"}
                      </button>
                    )}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => void handleCopy(entry)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {copiedId === entry.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        <span className="text-emerald-700">已复制 Markdown</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>复制 Markdown 总结</span>
                      </>
                    )}
                  </button>

                  {confirmDeleteId === entry.id ? (
                    <div className="flex items-center gap-1.5 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          if (onDelete(entry.id)) setConfirmDeleteId(null);
                        }}
                        className="rounded-full bg-rose-600 px-3 py-1 font-semibold text-white"
                      >
                        确认删除
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-full border border-slate-200 px-3 py-1 text-slate-600"
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(entry.id)}
                      className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>删除</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
