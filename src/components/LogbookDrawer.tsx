"use client";

import { useEffect, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { copyTextToClipboard } from "@/lib/clipboard";
import { exportEntryToMarkdown, filterLogbookEntries } from "@/lib/logbook";
import type { LogbookEntry } from "@/lib/schemas";

interface LogbookDrawerProps {
  open: boolean;
  entries: LogbookEntry[];
  onClose: () => void;
  onUpdateNote: (id: string, resolutionNote: string) => void;
  onDelete: (id: string) => void;
  onCopyFeedback?: (ok: boolean) => void;
}

export function LogbookDrawer({
  open,
  entries,
  onClose,
  onUpdateNote,
  onDelete,
  onCopyFeedback,
}: LogbookDrawerProps) {
  const [keyword, setKeyword] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftNote, setDraftNote] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const filtered = filterLogbookEntries(entries, keyword);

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
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="我的调试经验本"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <BookOpen className="h-4 w-4" />
            </div>
            <h2 className="text-base font-bold text-slate-900">
              我的调试经验本（{entries.length}）
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭经验本"
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-slate-100 px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索标题、故障现象、芯片或解决备注…"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center">
              <p className="text-sm font-semibold text-slate-700">
                {entries.length === 0
                  ? "经验本里还没有记录"
                  : "没有找到匹配的调试记录"}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {entries.length === 0
                  ? "完成一次智能诊断后，点击“存进经验本”即可沉淀自己的硬件维修宝典。"
                  : "换个关键词试试吧。"}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filtered.map((entry) => {
                const expanded = expandedId === entry.id;
                const editing = editingId === entry.id;
                const dateLabel = entry.createdAt.slice(0, 16).replace("T", " ");

                return (
                  <article
                    key={entry.id}
                    className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs transition hover:border-slate-300"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(expanded ? null : entry.id)
                        }
                        className="flex-1 text-left"
                      >
                        <h3 className="text-sm font-bold text-slate-900 hover:text-blue-700">
                          {entry.title}
                        </h3>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                          {dateLabel}
                          {entry.hadImages ? " · 曾附现场图" : ""}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedId(expanded ? null : entry.id)
                        }
                        aria-label={expanded ? "收起详情" : "展开详情"}
                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      >
                        {expanded ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </button>
                    </div>

                    {entry.resolutionNote && !editing && (
                      <p className="mt-2.5 rounded-xl bg-emerald-50/80 px-3 py-2 text-xs text-emerald-900">
                        <span className="font-bold">解决备注：</span>
                        {entry.resolutionNote}
                      </p>
                    )}

                    {expanded && (
                      <div className="mt-3 space-y-3 border-t border-slate-100 pt-3 text-xs text-slate-700">
                        <div>
                          <span className="font-bold text-slate-900">原始描述：</span>
                          <span>{entry.faultInput.description || "（仅图片）"}</span>
                        </div>
                        <div>
                          <span className="font-bold text-amber-900">安全提醒：</span>
                          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-amber-900">
                            {entry.diagnosis.safetyAlerts.map((a, i) => (
                              <li key={i}>{a}</li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <span className="font-bold text-slate-900">排查步骤：</span>
                          <ol className="mt-1 list-decimal space-y-1 pl-4">
                            {entry.diagnosis.steps.map((s) => (
                              <li key={s.id}>
                                <span className="font-semibold">{s.title}</span>（
                                {s.toolNeeded}）— {s.instruction}
                              </li>
                            ))}
                          </ol>
                        </div>

                        {editing ? (
                          <div className="space-y-2 rounded-xl bg-slate-50 p-3">
                            <textarea
                              rows={2}
                              maxLength={2000}
                              value={draftNote}
                              onChange={(e) => setDraftNote(e.target.value)}
                              placeholder="写下最终怎么修好的…"
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs text-slate-600"
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onUpdateNote(entry.id, draftNote.trim());
                                  setEditingId(null);
                                }}
                                className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white"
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
                            className="text-xs font-semibold text-blue-600 hover:underline"
                          >
                            {entry.resolutionNote ? "编辑解决备注" : "+ 补充最终解决备注"}
                          </button>
                        )}
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                      <button
                        type="button"
                        onClick={() => void handleCopy(entry)}
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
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
                              onDelete(entry.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded-lg bg-rose-600 px-2.5 py-1 font-semibold text-white"
                          >
                            确认删除
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-lg border border-slate-200 px-2 py-1 text-slate-600"
                          >
                            取消
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(entry.id)}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-rose-50 hover:text-rose-600"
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
        </div>
      </aside>
    </div>
  );
}
