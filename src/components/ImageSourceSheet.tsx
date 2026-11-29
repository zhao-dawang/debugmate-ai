"use client";

import { useEffect } from "react";
import { Camera, Image as ImageIcon } from "lucide-react";

interface ImageSourceSheetProps {
  open: boolean;
  remainingSlots: number;
  onPickCamera: () => void;
  onPickGallery: () => void;
  onClose: () => void;
}

export function ImageSourceSheet({
  open,
  remainingSlots,
  onPickCamera,
  onPickGallery,
  onClose,
}: ImageSourceSheetProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-3 pb-5 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="选择图片来源"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-2xl">
        <div className="px-4 pt-4 pb-1 text-center">
          <p className="text-xs font-semibold text-slate-500">
            选择上传方式（还可添加 {remainingSlots} 张）
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 p-4">
          <button
            type="button"
            onClick={() => {
              onPickCamera();
              onClose();
            }}
            className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-blue-200/90 bg-blue-50/70 px-4 py-4 text-blue-700 transition hover:bg-blue-50 active:scale-[0.98]"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-sm shadow-blue-600/20">
              <Camera className="h-5 w-5" />
            </span>
            <span className="text-sm font-bold text-slate-900">相机</span>
            <span className="text-[11px] text-slate-500">后置摄像头直拍</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onPickGallery();
              onClose();
            }}
            className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-slate-50/75 px-4 py-4 text-slate-700 transition hover:border-blue-200 hover:bg-slate-50 active:scale-[0.98]"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-900 text-white shadow-sm">
              <ImageIcon className="h-5 w-5" />
            </span>
            <span className="text-sm font-bold text-slate-900">相册</span>
            <span className="text-[11px] text-slate-500">从手机相册选图</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full border-t border-slate-100 py-3.5 text-center text-sm font-semibold text-slate-500 transition hover:bg-slate-50 hover:text-slate-800"
        >
          取消
        </button>
      </div>
    </div>
  );
}
