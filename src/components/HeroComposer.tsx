"use client";

import { isPages, openStudio } from "@/lib/pages";

import { useRef, useState } from "react";
import {
  ArrowRight,
  Brain,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  Tag,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { compressImageFile } from "@/lib/image-compress";
import { ImageSourceSheet } from "./ImageSourceSheet";
import {
  AVAILABLE_TOOLS,
  DEMO_CASES,
  QUICK_TAGS,
  type DemoCase,
} from "@/lib/presets";
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_IMAGES,
  type SpeedMode,
} from "@/lib/schemas";

const PAGES_IMAGE_ERROR = "本地演示仅支持文字，图片识别请点击“魔搭识图 ↗”";

interface HeroComposerProps {
  description: string;
  onDescriptionChange: (value: string) => void;
  selectedTags: string[];
  onToggleTag: (tag: string) => void;
  tools: string[];
  onToggleTool: (tool: string) => void;
  images: string[];
  onImagesChange: (next: string[]) => void;
  speedMode: SpeedMode;
  onSpeedModeChange: (mode: SpeedMode) => void;
  loading: boolean;
  onSubmit: () => void;
  onQuickRunCase: (demoCase: DemoCase) => void;
  compact?: boolean;
  hideHeading?: boolean;
}

export function HeroComposer({
  description,
  onDescriptionChange,
  selectedTags,
  onToggleTag,
  tools,
  onToggleTool,
  images,
  onImagesChange,
  speedMode,
  onSpeedModeChange,
  loading,
  onSubmit,
  onQuickRunCase,
  compact = false,
  hideHeading = false,
}: HeroComposerProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const compressingRef = useRef(false);
  const [imageSheetOpen, setImageSheetOpen] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [openTray, setOpenTray] = useState<"none" | "tools" | "tags">("none");

  const canSubmit =
    !loading &&
    !compressing &&
    (description.trim().length > 0 || images.length > 0);

  async function handleFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    if (isPages) {
      setUploadError(PAGES_IMAGE_ERROR);
      return;
    }

    if (compressing || compressingRef.current) return;

    setUploadError(null);
    const remainingSlots = MAX_IMAGES - images.length;
    if (remainingSlots <= 0) {
      setUploadError(`单次最多上传 ${MAX_IMAGES} 张图片，请先删除一张后再添加。`);
      return;
    }

    const batch = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      setUploadError(
        `单次最多上传 ${MAX_IMAGES} 张图片，已自动选取前 ${remainingSlots} 张。`,
      );
    }

    compressingRef.current = true;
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
      compressingRef.current = false;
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
      if (isPages) {
        setUploadError(PAGES_IMAGE_ERROR);
        return;
      }
      if (compressing || compressingRef.current) return;
      void handleFiles(imageFiles);
    }
  }

  function handleOpenImagePicker() {
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 767px)").matches
    ) {
      setImageSheetOpen(true);
      return;
    }
    fileInputRef.current?.click();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && canSubmit) {
      e.preventDefault();
      onSubmit();
    }
  }

  const toolsSummary =
    tools.length === 0
      ? "仅目视"
      : tools.length <= 2
        ? tools.join("·")
        : `${tools.slice(0, 2).join("·")} +${tools.length - 2}`;

  return (
    <div className="mx-auto w-full max-w-3xl">
      {!compact && !hideHeading && (
        <div className="mb-5 text-center sm:mb-7">
          <h1 className="text-[clamp(21px,7vw,26px)] leading-[1.35] font-extrabold tracking-tight text-[#0e254d] sm:text-5xl">
            硬件排错，
            <span className="bg-gradient-to-r from-[#213fd9] via-[#0079e3] to-[#008b9e] bg-clip-text text-transparent">
              不再盲目试错
            </span>
          </h1>
          <p className="mt-2 text-balance text-xs text-slate-600 sm:mt-3 sm:text-sm">
            {isPages ? "选择故障案例或输入现象，按手头的工具体验排查流程" : "描述故障或上传电路板照片，按手头的工具生成排查清单"}
          </p>
        </div>
      )}

      {/* 居中大气 AI 输入框（Perplexity / Kimi 风格） */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (isPages || compressing) return;
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files?.length) {
            if (isPages) {
              setUploadError(PAGES_IMAGE_ERROR);
              return;
            }
            if (compressing || compressingRef.current) return;
            void handleFiles(e.dataTransfer.files);
          }
        }}
        className={`hero-composer relative overflow-hidden rounded-3xl transition sm:rounded-[26px] ${
          dragging && !isPages
            ? "border-blue-500 ring-4 ring-blue-500/15"
            : ""
        }`}
      >
        {dragging && !isPages && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-blue-50/95 backdrop-blur-xs">
            <div className="rounded-2xl border-2 border-dashed border-blue-500 bg-white px-5 py-3 text-sm font-bold text-blue-700 shadow-sm">
              松开即可上传电路板 / 芯片丝印照片（自动压缩）
            </div>
          </div>
        )}

        <div className="px-4 pt-3.5 pb-2 sm:px-6 sm:pt-5">
          <label htmlFor="fault-description" className="sr-only">
            故障描述
          </label>
          <textarea
            id="fault-description"
            rows={compact ? 3 : 4}
            maxLength={MAX_DESCRIPTION_LENGTH}
            value={description}
            onChange={(e) => {
              if (uploadError) setUploadError(null);
              onDescriptionChange(e.target.value);
            }}
            onPaste={handlePaste}
            onKeyDown={handleKeyDown}
            placeholder={isPages ? "例如：上电后电源灯不亮，稳压芯片发烫……" : "遇到了什么板子故障？直接用大白话描述，或粘贴电路板/芯片截图……"}
            className="w-full resize-none bg-transparent text-base leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none sm:text-[15px]"
          />

          {/* 已选标签小胶囊 */}
          {selectedTags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {selectedTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => onToggleTag(tag)}
                  className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
                >
                  <span>{tag}</span>
                  <X className="h-3 w-3" />
                </button>
              ))}
            </div>
          )}

          {/* 图片缩略图 */}
          {images.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2.5">
              {images.map((src, idx) => (
                <div
                  key={`${idx}-${src.slice(-16)}`}
                  className="group relative h-16 w-16 overflow-hidden rounded-xl border border-slate-200 bg-slate-50 shadow-2xs"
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

          {uploadError && (
            <div
              role="alert"
              className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700"
            >
              <span>{uploadError}</span>
              <button
                type="button"
                aria-label="关闭提示"
                onClick={() => setUploadError(null)}
                className="shrink-0 rounded-md p-0.5 text-rose-500 transition hover:bg-rose-100 hover:text-rose-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* 可折叠：我的手头工具选择抽屉 */}
        {openTray === "tools" && (
          <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3.5 sm:px-6">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">
                {isPages
                  ? "勾选手头有的工具（自动记住）；离线演示会跳过缺少仪器的步骤"
                  : "勾选手头有的工具（自动记住）；AI 仅按已选工具生成排查步骤"}
              </span>
              <button
                type="button"
                onClick={() => setOpenTray("none")}
                className="text-slate-400 hover:text-slate-700"
              >
                收起
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {AVAILABLE_TOOLS.map((tool) => {
                const checked = tools.includes(tool);
                return (
                  <button
                    key={tool}
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => onToggleTool(tool)}
                    className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition ${
                      checked
                        ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    }`}
                  >
                    {checked && <Check className="h-3 w-3 text-emerald-600" />}
                    <span>{tool}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 可折叠：快捷标签选择抽屉 */}
        {openTray === "tags" && (
          <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3.5 sm:px-6">
            <div className="mb-2 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">
                选填常用故障标签（不点完全不影响自由提问）
              </span>
              <button
                type="button"
                onClick={() => setOpenTray("none")}
                className="text-slate-400 hover:text-slate-700"
              >
                收起
              </button>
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
                        ? "border-blue-600 bg-blue-600 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:text-blue-700"
                    }`}
                  >
                    {active ? `✓ ${tag}` : tag}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 输入框内置底栏：手机端上下两行舒展排布（主按钮全宽易点），桌面端单行左右对齐 */}
        <div className="flex flex-col gap-2.5 border-t border-slate-100 bg-slate-50/40 px-3.5 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={compressing || images.length >= MAX_IMAGES}
              onClick={isPages ? openStudio : handleOpenImagePicker}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-700 disabled:opacity-50 sm:px-3"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>
                {isPages ? "魔搭识图 ↗" : compressing ? "压缩中…" : `传图 ${images.length}/${MAX_IMAGES}`}
              </span>
            </button>
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              aria-label="调用手机后置相机拍照上传"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) {
                  void handleFiles(e.target.files);
                  e.target.value = "";
                }
              }}
            />
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              aria-label="从相册或本地选择图片"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) {
                  void handleFiles(e.target.files);
                  e.target.value = "";
                }
              }}
            />

            <button
              type="button"
              onClick={() =>
                setOpenTray((t) => (t === "tools" ? "none" : "tools"))
              }
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                openTray === "tools"
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
              }`}
            >
              <Wrench className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              <span className="max-w-[96px] truncate sm:max-w-none">{toolsSummary}</span>
              {openTray === "tools" ? (
                <ChevronUp className="h-3 w-3 shrink-0" />
              ) : (
                <ChevronDown className="h-3 w-3 shrink-0" />
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                setOpenTray((t) => (t === "tags" ? "none" : "tags"))
              }
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition sm:px-3 ${
                openTray === "tags" || selectedTags.length > 0
                  ? "border-blue-200 bg-blue-50 text-blue-700"
                  : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
              }`}
            >
              <Tag className="h-3.5 w-3.5" />
              <span>
                标签{selectedTags.length > 0 ? ` (${selectedTags.length})` : ""}
              </span>
            </button>

            <div
              className={isPages ? "hidden" : "inline-flex rounded-full border border-slate-200 bg-white p-0.5 text-[11px] font-semibold"}
              role="group"
              aria-label="推理速度模式"
            >
              <button
                type="button"
                title="关闭隐藏长思考，约 2~3 秒快速出清单且省约 70% Token"
                onClick={() => onSpeedModeChange("fast")}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-1 transition sm:px-2.5 ${
                  speedMode === "fast"
                    ? "bg-blue-600 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Zap className="h-3 w-3" />
                <span>极速</span>
              </button>
              <button
                type="button"
                title="开启深度推理链分析疑难复杂故障，实时展示思路"
                onClick={() => onSpeedModeChange("deep")}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-1 transition sm:px-2.5 ${
                  speedMode === "deep"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Brain className="h-3 w-3" />
                <span>深度</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            disabled={!canSubmit}
            onClick={onSubmit}
            className="diagnose-action inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-blue-600 to-sky-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:from-blue-700 hover:to-blue-600 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-none disabled:bg-slate-200 disabled:text-slate-500 sm:w-auto sm:py-2"
          >
            {loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>诊断中…</span>
              </>
            ) : (
              <>
                <span>{isPages ? "查看演示清单" : "开始诊断"}</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* 居中快捷案例建议条 */}
      {!compact && (
        <div className="mt-3.5 flex flex-wrap items-center justify-center gap-1.5 sm:mt-4 sm:gap-2">
          <span className="hidden text-xs text-slate-400 sm:inline">快速试一试：</span>
          {DEMO_CASES.map((demoCase) => (
            <button
              key={demoCase.id}
              type="button"
              disabled={loading}
              onClick={() => onQuickRunCase(demoCase)}
              className="rounded-full border border-slate-200/90 bg-white/90 px-3 py-1.5 text-[11px] font-medium text-slate-700 shadow-2xs transition hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-700 disabled:opacity-50 sm:px-3.5 sm:text-xs"
            >
              {demoCase.label.replace(/^案例 \d+：/, "")} →
            </button>
          ))}
        </div>
      )}

      <ImageSourceSheet
        open={imageSheetOpen}
        remainingSlots={Math.max(0, MAX_IMAGES - images.length)}
        onPickCamera={() => cameraInputRef.current?.click()}
        onPickGallery={() => fileInputRef.current?.click()}
        onClose={() => setImageSheetOpen(false)}
      />
    </div>
  );
}
