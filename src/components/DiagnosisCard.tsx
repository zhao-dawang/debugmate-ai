"use client";

import { useRef, useState } from "react";
import {
  AlertTriangle,
  BookmarkPlus,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Loader2,
  MessageSquarePlus,
  Search,
  Send,
  Wrench,
  X,
} from "lucide-react";
import { compressImageFile } from "@/lib/image-compress";
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_IMAGES,
  type DiagnoseResponse,
} from "@/lib/schemas";

export interface DiagnosisRound {
  roundNumber: number;
  isDemo: boolean;
  userFeedback?: string;
  diagnosis: DiagnoseResponse;
  checkedStepIds: string[];
}

interface DiagnosisCardProps {
  rounds: DiagnosisRound[];
  loading: boolean;
  onToggleStep: (roundIndex: number, stepId: string) => void;
  onFollowUp: (feedback: string, images: string[]) => Promise<boolean>;
  onOpenSaveModal: () => void;
}

function likelihoodBadgeClass(likelihood: "高" | "中" | "低"): string {
  if (likelihood === "高") {
    return "border-rose-200 bg-rose-50 text-rose-700";
  }
  if (likelihood === "中") {
    return "border-amber-200 bg-amber-50 text-amber-800";
  }
  return "border-slate-200 bg-slate-100 text-slate-600";
}

export function DiagnosisCard({
  rounds,
  loading,
  onToggleStep,
  onFollowUp,
  onOpenSaveModal,
}: DiagnosisCardProps) {
  const [followUpText, setFollowUpText] = useState("");
  const [followUpImages, setFollowUpImages] = useState<string[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [expandedPrevRounds, setExpandedPrevRounds] = useState<Record<number, boolean>>({});
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (rounds.length === 0) return null;

  const latestIndex = rounds.length - 1;
  const latestRound = rounds[latestIndex];
  const prevRounds = rounds.slice(0, latestIndex);
  const { diagnosis, checkedStepIds } = latestRound;

  const completedCount = diagnosis.steps.filter((s) =>
    checkedStepIds.includes(s.id),
  ).length;
  const progressPct = Math.round(
    (completedCount / Math.max(1, diagnosis.steps.length)) * 100,
  );

  const canSendFollowUp =
    !loading &&
    !compressing &&
    (followUpText.trim().length > 0 || followUpImages.length > 0);

  async function handleFollowUpFiles(fileList: FileList) {
    setUploadError(null);
    const remaining = MAX_IMAGES - followUpImages.length;
    if (remaining <= 0) {
      setUploadError(`跟进追问最多附带 ${MAX_IMAGES} 张图片。`);
      return;
    }
    const batch = Array.from(fileList).slice(0, remaining);
    setCompressing(true);
    try {
      const next = [...followUpImages];
      for (const file of batch) {
        next.push(await compressImageFile(file));
      }
      setFollowUpImages(next);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "图片处理失败。");
    } finally {
      setCompressing(false);
    }
  }

  async function handleSubmitFollowUp() {
    if (!canSendFollowUp) return;
    const text = followUpText.trim();
    const imgs = [...followUpImages];
    const ok = await onFollowUp(text, imgs);
    if (ok) {
      setFollowUpText("");
      setFollowUpImages([]);
      setUploadError(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* 历史轮次折叠区 */}
      {prevRounds.length > 0 && (
        <div className="space-y-2">
          {prevRounds.map((round, idx) => {
            const expanded = Boolean(expandedPrevRounds[idx]);
            return (
              <div
                key={round.roundNumber}
                className="rounded-xl border border-slate-200 bg-white/80"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedPrevRounds((prev) => ({
                      ...prev,
                      [idx]: !prev[idx],
                    }))
                  }
                  className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  <span className="truncate">
                    历史第 {round.roundNumber} 轮：{round.diagnosis.summary}（已完成{" "}
                    {round.checkedStepIds.length}/{round.diagnosis.steps.length} 步）
                  </span>
                  {expanded ? (
                    <ChevronUp className="h-4 w-4 shrink-0" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0" />
                  )}
                </button>
                {expanded && (
                  <div className="border-t border-slate-100 px-4 py-3 text-xs text-slate-600 space-y-2">
                    {round.userFeedback && (
                      <p className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-slate-700">
                        <span className="font-semibold">当时反馈：</span>
                        {round.userFeedback}
                      </p>
                    )}
                    <ul className="list-disc space-y-1 pl-4">
                      {round.diagnosis.steps.map((s) => (
                        <li
                          key={s.id}
                          className={
                            round.checkedStepIds.includes(s.id)
                              ? "text-emerald-700 line-through"
                              : ""
                          }
                        >
                          {s.title}（{s.toolNeeded}）
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 最新一轮主诊断卡片 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-blue-600 px-2 py-0.5 text-xs font-bold text-white">
                第 {latestRound.roundNumber} 轮诊断
              </span>
              {latestRound.isDemo && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                  示例演示数据
                </span>
              )}
            </div>
            <h2 className="text-base font-bold text-slate-900 sm:text-lg">
              {diagnosis.summary}
            </h2>
          </div>

          <button
            type="button"
            onClick={onOpenSaveModal}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 transition hover:border-emerald-300 hover:bg-emerald-100"
          >
            <BookmarkPlus className="h-4 w-4" />
            <span>存进我的经验本</span>
          </button>
        </div>

        {/* ⚡ 安全提醒 */}
        <div className="mb-5 rounded-xl border-l-4 border-amber-500 bg-amber-50/90 p-4">
          <div className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-amber-950">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <span>安全提醒（动手前先看！）</span>
          </div>
          <ul className="space-y-1 text-xs leading-relaxed text-amber-950/90 sm:text-sm">
            {diagnosis.safetyAlerts.map((alert, idx) => (
              <li key={idx}>• {alert}</li>
            ))}
          </ul>
        </div>

        {/* 🔍 最可能原因排序 */}
        <div className="mb-6">
          <div className="mb-2.5 flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <Search className="h-4 w-4 text-blue-600" />
            <span>最可能的故障原因（按概率从高到低）</span>
          </div>
          <div className="grid gap-2.5">
            {diagnosis.probableCauses.map((cause, idx) => (
              <div
                key={`${cause.title}-${idx}`}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
              >
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    {idx + 1}. {cause.title}
                  </h3>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-xs font-bold ${likelihoodBadgeClass(cause.likelihood)}`}
                  >
                    概率：{cause.likelihood}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
                  {cause.reason}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* ✅ 一步步可勾选排查清单 */}
        <div className="mb-6">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              ✅ 逐步排查清单（做完一步勾一步）
            </h3>
            <span className="font-mono text-xs font-semibold text-emerald-700">
              已完成 {completedCount}/{diagnosis.steps.length} 步
            </span>
          </div>
          <div className="mb-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="space-y-3">
            {diagnosis.steps.map((step, idx) => {
              const checked = checkedStepIds.includes(step.id);
              return (
                <div
                  key={step.id}
                  className={`rounded-xl border p-4 transition ${
                    checked
                      ? "border-emerald-200 bg-emerald-50/50"
                      : "border-slate-200 bg-white hover:border-blue-200"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      aria-label={`标记步骤 ${idx + 1} 为${checked ? "未完成" : "已完成"}`}
                      onClick={() => onToggleStep(latestIndex, step.id)}
                      className="mt-0.5 shrink-0 text-slate-400 transition hover:text-emerald-600"
                    >
                      {checked ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                      ) : (
                        <Circle className="h-5 w-5" />
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`text-sm font-bold ${
                            checked
                              ? "text-emerald-900 line-through"
                              : "text-slate-900"
                          }`}
                        >
                          步骤 {idx + 1}：{step.title}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                          <Wrench className="h-3 w-3 text-slate-500" />
                          {step.toolNeeded}
                        </span>
                      </div>
                      <p className="mb-2.5 text-xs leading-relaxed text-slate-700 sm:text-sm">
                        {step.instruction}
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div className="rounded-lg bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950">
                          <span className="font-bold text-emerald-800">正常参考：</span>
                          {step.expectedNormal}
                        </div>
                        <div className="rounded-lg bg-rose-50/70 px-3 py-2 text-xs text-rose-950">
                          <span className="font-bold text-rose-800">异常说明：</span>
                          {step.ifAbnormal}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 💬 汇报测量结果，继续下一步 */}
        <div className="rounded-xl border border-blue-200/80 bg-blue-50/40 p-4">
          <div className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <MessageSquarePlus className="h-4 w-4 text-blue-600" />
            <span>汇报测量结果，让 AI 给你下一步</span>
          </div>
          <p className="mb-3 text-xs text-slate-600">{diagnosis.nextPromptHint}</p>

          <textarea
            rows={2}
            maxLength={MAX_DESCRIPTION_LENGTH}
            value={followUpText}
            onChange={(e) => setFollowUpText(e.target.value)}
            placeholder="例如：断电测了 3.3V-GND 没短路，但上电测稳压输出只有 1.2V，芯片还是很烫……"
            className="mb-2.5 w-full resize-y rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none sm:text-sm"
          />

          {uploadError && (
            <p className="mb-2 text-xs font-medium text-rose-700">{uploadError}</p>
          )}

          {followUpImages.length > 0 && (
            <div className="mb-2.5 flex flex-wrap gap-2">
              {followUpImages.map((src, idx) => (
                <div
                  key={idx}
                  className="relative h-14 w-14 overflow-hidden rounded-lg border border-slate-200 bg-white"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt="追问附图" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    aria-label="移除追问图片"
                    onClick={() =>
                      setFollowUpImages((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="absolute top-0.5 right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-slate-900/75 text-white"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={compressing || followUpImages.length >= MAX_IMAGES}
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>{compressing ? "压缩中..." : "附新照片"}</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) {
                    void handleFollowUpFiles(e.target.files);
                    e.target.value = "";
                  }
                }}
              />
            </div>

            <button
              type="button"
              disabled={!canSendFollowUp}
              onClick={handleSubmitFollowUp}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 sm:text-sm"
            >
              {loading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>分析新数据中…</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  <span>继续下一步排查</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
