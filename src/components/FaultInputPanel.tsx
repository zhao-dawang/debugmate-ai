"use client";

import { useRef, useState } from "react";
import {
  Camera,
  Loader2,
  Rocket,
  ShieldAlert,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { compressImageFile } from "@/lib/image-compress";
import {
  AVAILABLE_TOOLS,
  DEMO_CASES,
  QUICK_TAGS,
  type DemoCase,
} from "@/lib/presets";
import { MAX_DESCRIPTION_LENGTH, MAX_IMAGES } from "@/lib/schemas";

interface FaultInputPanelProps {
  description: string;
  onDescriptionChange: (value: string) => void;
  selectedTags: string[];
  onToggleTag: (tag: string) => void;
  tools: string[];
  onToggleTool: (tool: string) => void;
  images: string[];
  onImagesChange: (next: string[]) => void;
  loading: boolean;
  onSubmit: () => void;
  onSelectDemoCase: (demoCase: DemoCase) => void;
}

export function FaultInputPanel({
  description,
  onDescriptionChange,
  selectedTags,
  onToggleTag,
  tools,
  onToggleTool,
  images,
  onImagesChange,
  loading,
  onSubmit,
  onSelectDemoCase,
}: FaultInputPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [dragging, setDragging] = useState(false);

  const canSubmit =
    !loading &&
    !compressing &&
    (description.trim().length > 0 || images.length > 0);

  async function handleFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setUploadError(null);
    const remainingSlots = MAX_IMAGES - images.length;
    if (remainingSlots <= 0) {
      setUploadError(`单次最多上传 ${MAX_IMAGES} 张图片，请先删除一张后再添加。`);
      return;
    }

    const batch = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      setUploadError(`单次最多上传 ${MAX_IMAGES} 张图片，已自动取前 ${remainingSlots} 张。`);
    }

    setCompressing(true);
    try {
      const nextImages = [...images];
      for (const file of batch) {
        const compressed = await compressImageFile(file);
        nextImages.push(compressed);
      }
      onImagesChange(nextImages);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "图片处理失败，请重试。",
      );
    } finally {
      setCompressing(false);
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;
    const imageFiles: File[] = [];
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) imageFiles.push(file);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      void handleFiles(imageFiles);
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
      {/* 一键体验案例 */}
      <div className="mb-5">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
          <Sparkles className="h-3.5 w-3.5 text-blue-600" />
          <span>没思路或想快速试玩？点一个真实调试案例自动填入：</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {DEMO_CASES.map((demoCase) => (
            <button
              key={demoCase.id}
              type="button"
              onClick={() => onSelectDemoCase(demoCase)}
              disabled={loading}
              className="rounded-lg border border-blue-200 bg-blue-50/70 px-2.5 py-1.5 text-xs font-medium text-blue-800 transition hover:border-blue-300 hover:bg-blue-100 disabled:opacity-50"
            >
              {demoCase.label}
            </button>
          ))}
        </div>
      </div>

      {/* 主入口：自由自然语言描述 */}
      <div className="mb-4">
        <div className="mb-1.5 flex items-baseline justify-between">
          <label
            htmlFor="fault-description"
            className="text-sm font-bold text-slate-900"
          >
            1. 像跟老师傅说话一样，直接描述故障
          </label>
          <span className="font-mono text-xs text-slate-400">
            {description.length}/{MAX_DESCRIPTION_LENGTH}
          </span>
        </div>
        <p className="mb-2 text-xs text-slate-500">
          任何冷门或未列出的现象都可以直接写；支持在框内按{" "}
          <kbd className="rounded border border-slate-200 bg-slate-100 px-1 py-0.5 font-mono text-[11px]">
            Ctrl+V
          </kbd>{" "}
          直接粘贴截图。
        </p>
        <textarea
          id="fault-description"
          rows={4}
          maxLength={MAX_DESCRIPTION_LENGTH}
          value={description}
          onChange={(e) => onDescriptionChange(e.target.value)}
          onPaste={handlePaste}
          placeholder="例如：5V 上电后电源灯不亮，AMS1117 芯片几秒内明显发烫；或者：步进电机上电只嗡嗡抖动不转……"
          className="w-full resize-y rounded-xl border border-slate-300 bg-slate-50/50 px-3.5 py-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
        />
      </div>

      {/* 可选传图 */}
      <div className="mb-5">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files?.length) {
              void handleFiles(e.dataTransfer.files);
            }
          }}
          className={`rounded-xl border border-dashed p-3.5 transition ${
            dragging
              ? "border-blue-500 bg-blue-50/70"
              : "border-slate-300 bg-slate-50/60 hover:border-slate-400"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <Camera className="h-4 w-4 shrink-0 text-slate-500" />
              <span>
                可选上传板子照片 / 接线图 / 芯片丝印（最多 {MAX_IMAGES} 张，自动压缩）
              </span>
            </div>
            <button
              type="button"
              disabled={compressing || images.length >= MAX_IMAGES}
              onClick={() => fileInputRef.current?.click()}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {compressing ? "压缩处理中..." : "选择图片"}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) {
                  void handleFiles(e.target.files);
                  e.target.value = "";
                }
              }}
            />
          </div>

          <p className="mt-1.5 flex items-center gap-1 text-[11px] text-slate-400">
            <ShieldAlert className="h-3 w-3 shrink-0" />
            <span>隐私提醒：请勿上传涉及公司保密协议的内部原理图或敏感资料。</span>
          </p>

          {uploadError && (
            <p className="mt-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700">
              {uploadError}
            </p>
          )}

          {images.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-3">
              {images.map((src, idx) => (
                <div
                  key={`${idx}-${src.slice(-16)}`}
                  className="group relative h-20 w-20 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={src}
                    alt={`上传的现场图 ${idx + 1}`}
                    className="h-full w-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label={`移除第 ${idx + 1} 张图片`}
                    onClick={() =>
                      onImagesChange(images.filter((_, i) => i !== idx))
                    }
                    className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900/75 text-white transition hover:bg-rose-600"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 可选快捷标签（绝不卡死用户） */}
      <div className="mb-5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-700">
            2. 懒得打字？可选点几个常用标签（全选填，不点完全不影响）
          </span>
          {selectedTags.length > 0 && (
            <span className="font-mono text-[11px] text-blue-600">
              已选 {selectedTags.length} 项
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_TAGS.map((tag) => {
            const active = selectedTags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => onToggleTag(tag)}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? "border-blue-600 bg-blue-600 text-white shadow-xs"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100"
                }`}
              >
                {active ? `✓ ${tag}` : tag}
              </button>
            );
          })}
        </div>
      </div>

      {/* 手头常用工具（自动记忆） */}
      <div className="mb-6 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-800">
          <Wrench className="h-3.5 w-3.5 text-blue-600" />
          <span>3. 我手头的工具（勾一次自动记住，AI 绝不推荐你没有的仪器）</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {AVAILABLE_TOOLS.map((tool) => {
            const checked = tools.includes(tool);
            return (
              <label
                key={tool}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition select-none ${
                  checked
                    ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggleTool(tool)}
                  className="h-3.5 w-3.5 rounded accent-emerald-600"
                />
                <span>{tool}</span>
              </label>
            );
          })}
        </div>
      </div>

      {/* 提交按钮 */}
      <button
        type="button"
        disabled={!canSubmit}
        onClick={onSubmit}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-sm shadow-blue-600/20 transition hover:bg-blue-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
      >
        {loading ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>正在结合你的工具清单分析故障原因…</span>
          </>
        ) : (
          <>
            <Rocket className="h-4 w-4" />
            <span>开始智能诊断</span>
          </>
        )}
      </button>
    </section>
  );
}
