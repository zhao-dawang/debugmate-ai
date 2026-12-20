"use client";

import { useEffect, useRef, useState } from "react";
import { BookmarkPlus, X } from "lucide-react";

interface SaveLogModalProps {
  initialTitle: string;
  onConfirm: (title: string, resolutionNote: string) => boolean;
  onClose: () => void;
}

export function SaveLogModal({
  initialTitle,
  onConfirm,
  onClose,
}: SaveLogModalProps) {
  const safeInitialTitle = initialTitle.trim().slice(0, 200);
  const [title, setTitle] = useState(safeInitialTitle);
  const [resolutionNote, setResolutionNote] = useState("");
  const [saveFailed, setSaveFailed] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const backdropPointerDownRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
    titleRef.current?.focus({ preventScroll: true });
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);

  function close() {
    if (dialogRef.current?.open) {
      dialogRef.current.close();
    }
    onClose();
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const saved = onConfirm(
      (title.trim() || safeInitialTitle).slice(0, 200),
      resolutionNote.trim().slice(0, 2000),
    );
    if (saved) close();
    else setSaveFailed(true);
  }

  return (
    <dialog
      ref={dialogRef}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-transparent p-4 open:flex open:items-center open:justify-center backdrop:bg-slate-900/45 backdrop:backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="保存到我的调试经验本"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onPointerDown={(e) => {
        backdropPointerDownRef.current = e.target === e.currentTarget;
      }}
      onPointerCancel={() => {
        backdropPointerDownRef.current = false;
      }}
      onClick={(e) => {
        const startedOnBackdrop = backdropPointerDownRef.current;
        backdropPointerDownRef.current = false;
        if (startedOnBackdrop && e.target === e.currentTarget) close();
      }}
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <BookmarkPlus className="h-4 w-4" />
            </div>
            <h2 className="text-base font-bold text-slate-900">
              存进我的调试经验本
            </h2>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="关闭弹窗"
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="log-title"
              className="mb-1.5 block text-xs font-bold text-slate-700"
            >
              案例标题
            </label>
            <input
              id="log-title"
              ref={titleRef}
              type="text"
              required
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-base text-slate-900 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15 focus:outline-none sm:text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="log-note"
              className="mb-1.5 block text-xs font-bold text-slate-700"
            >
              最终查明原因 / 解决备注（选填，修完再回来补也可以）
            </label>
            <textarea
              id="log-note"
              rows={3}
              maxLength={2000}
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              placeholder="例如：最后发现是 C3 滤波电容焊盘连锡，用烙铁清理后 3.3V 恢复正常。"
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/15 focus:outline-none sm:text-sm"
            />
          </div>

          <p className="text-[11px] leading-relaxed text-slate-500">
            记录仅保存在当前浏览器本地（不上传云端，也不保存大体积原图），支持随时搜索和一键导出 Markdown 总结。
          </p>

          {saveFailed && (
            <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-800">
              经验本操作失败，草稿还在。请检查本地存储权限或可用空间后重试。
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={close}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-700"
            >
              确认保存
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
