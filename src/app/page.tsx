"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, FlaskConical } from "lucide-react";
import { ClarifyCard } from "@/components/ClarifyCard";
import { DiagnosisCard, type DiagnosisRound } from "@/components/DiagnosisCard";
import { DiagnosisSkeleton } from "@/components/DiagnosisSkeleton";
import { EmptyWorkbench } from "@/components/EmptyWorkbench";
import { FaultInputPanel } from "@/components/FaultInputPanel";
import { Header } from "@/components/Header";
import { LogbookDrawer } from "@/components/LogbookDrawer";
import { SaveLogModal } from "@/components/SaveLogModal";
import {
  buildFollowUpHistory,
  buildRoundOneContext,
} from "@/lib/conversation";
import {
  deleteLogbookEntry,
  loadLogbook,
  loadSavedTools,
  saveLogbookEntry,
  saveTools,
  updateLogbookNote,
} from "@/lib/logbook";
import { DEFAULT_TOOLS, type DemoCase } from "@/lib/presets";
import type {
  AiResult,
  ClarificationAnswer,
  ClarifyResponse,
  HistoryTurn,
  LogbookEntry,
} from "@/lib/schemas";

type ApiResponse =
  | (AiResult & { isDemo?: boolean })
  | { error: string; code?: string };

interface SessionSnapshot {
  description: string;
  selectedTags: string[];
  hadImages: boolean;
}

export default function WorkbenchPage() {
  const [demoMode, setDemoMode] = useState(false);
  const [description, setDescription] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tools, setTools] = useState<string[]>([...DEFAULT_TOOLS]);
  const [images, setImages] = useState<string[]>([]);

  const [sessionId, setSessionId] = useState(1);
  const [sessionSnapshot, setSessionSnapshot] = useState<SessionSnapshot>({
    description: "",
    selectedTags: [],
    hadImages: false,
  });

  const [loading, setLoading] = useState(false);
  const [isFollowUpLoading, setIsFollowUpLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [pendingClarify, setPendingClarify] = useState<{
    data: ClarifyResponse;
    isDemo: boolean;
  } | null>(null);
  const [rounds, setRounds] = useState<DiagnosisRound[]>([]);

  const [logbook, setLogbook] = useState<LogbookEntry[]>([]);
  const [logbookOpen, setLogbookOpen] = useState(false);
  const [saveModalOpen, setSaveModalOpen] = useState(false);

  // 客户端挂载后再从 localStorage 同步工具与经验本，避免 SSR/CSR Hydration 不一致
  useEffect(() => {
    setTools(loadSavedTools());
    setLogbook(loadLogbook());
  }, []);

  function showToast(msg: string) {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? null : curr));
    }, 3000);
  }

  function handleToggleTag(tag: string) {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  }

  function handleToggleTool(tool: string) {
    setTools((prev) => {
      const next = prev.includes(tool)
        ? prev.filter((t) => t !== tool)
        : [...prev, tool];
      saveTools(next);
      return next;
    });
  }

  function handleNewSession() {
    setSessionId((id) => id + 1);
    setDescription("");
    setSelectedTags([]);
    setImages([]);
    setPendingClarify(null);
    setRounds([]);
    setErrorMsg(null);
    setSessionSnapshot({ description: "", selectedTags: [], hadImages: false });
    showToast("已开启全新排查工作台");
  }

  function handleFillDemoCase(demoCase: DemoCase) {
    setDescription(demoCase.description);
    setSelectedTags([...demoCase.tags]);
    setImages([]);
    setErrorMsg(null);
    showToast(`已填入「${demoCase.label}」，点左侧按钮即可诊断`);
  }

  function handleRunDemoCase(demoCase: DemoCase) {
    const nextTags = [...demoCase.tags];
    setDescription(demoCase.description);
    setSelectedTags(nextTags);
    setImages([]);
    setErrorMsg(null);
    void callDiagnoseApi({
      desc: demoCase.description,
      tags: nextTags,
      imgs: [],
      appendRound: false,
      startFreshSession: true,
    });
  }

  async function callDiagnoseApi(payload: {
    desc: string;
    tags?: string[];
    imgs: string[];
    history?: HistoryTurn[];
    checkedSteps?: string[];
    clarificationAnswers?: ClarificationAnswer[];
    skipClarify?: boolean;
    overrideDemoMode?: boolean;
    appendRound?: boolean;
    startFreshSession?: boolean;
    userFeedbackLabel?: string;
  }): Promise<boolean> {
    const activeTags = payload.tags ?? selectedTags;
    const isFollowUp = Boolean(payload.appendRound);

    if (payload.startFreshSession) {
      setSessionId((id) => id + 1);
      setPendingClarify(null);
      setRounds([]);
      setSessionSnapshot({
        description: payload.desc,
        selectedTags: [...activeTags],
        hadImages: payload.imgs.length > 0,
      });
    }

    setLoading(true);
    setIsFollowUpLoading(isFollowUp);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/diagnose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: payload.desc,
          selectedTags: activeTags,
          tools,
          images: payload.imgs,
          history: payload.history ?? [],
          checkedSteps: payload.checkedSteps ?? [],
          clarificationAnswers: payload.clarificationAnswers ?? [],
          skipClarify: payload.skipClarify ?? false,
          demoMode: payload.overrideDemoMode ?? demoMode,
        }),
      });

      const data = (await res.json()) as ApiResponse;

      if (!res.ok || "error" in data) {
        setErrorMsg(
          "error" in data ? data.error : "诊断请求失败，请稍后重试。",
        );
        return false;
      }

      const isDemo = Boolean(data.isDemo);

      if (data.mode === "clarify") {
        setPendingClarify({ data, isDemo });
        setRounds([]);
        return true;
      }

      setPendingClarify(null);
      if (isFollowUp) {
        if (payload.imgs.length > 0) {
          setSessionSnapshot((prev) => ({ ...prev, hadImages: true }));
        }
        setRounds((prev) => [
          ...prev,
          {
            roundNumber: prev.length + 1,
            isDemo,
            userFeedback: payload.userFeedbackLabel,
            diagnosis: data,
            checkedStepIds: [],
          },
        ]);
      } else {
        setRounds([
          {
            roundNumber: 1,
            isDemo,
            userFeedback: buildRoundOneContext(
              payload.desc,
              payload.clarificationAnswers ?? [],
              payload.imgs.length > 0,
            ),
            diagnosis: data,
            checkedStepIds: [],
          },
        ]);
      }
      return true;
    } catch {
      setErrorMsg(
        "无法连接到诊断接口，请确认网络与服务运行正常，或切换右上角“离线演示”重试。",
      );
      return false;
    } finally {
      setLoading(false);
      setIsFollowUpLoading(false);
    }
  }

  function handleStartDiagnosis(overrideDemo?: boolean) {
    void callDiagnoseApi({
      desc: description,
      imgs: images,
      overrideDemoMode: overrideDemo,
      appendRound: false,
      startFreshSession: true,
    });
  }

  function handleSubmitClarification(answers: ClarificationAnswer[]) {
    void callDiagnoseApi({
      desc: sessionSnapshot.description || description,
      tags: sessionSnapshot.selectedTags,
      imgs: images,
      clarificationAnswers: answers,
      skipClarify: true,
      appendRound: false,
    });
  }

  function handleSkipClarification() {
    void callDiagnoseApi({
      desc: sessionSnapshot.description || description,
      tags: sessionSnapshot.selectedTags,
      imgs: images,
      skipClarify: true,
      appendRound: false,
    });
  }

  function handleToggleStep(roundIndex: number, stepId: string) {
    setRounds((prev) =>
      prev.map((round, idx) => {
        if (idx !== roundIndex) return round;
        const exists = round.checkedStepIds.includes(stepId);
        return {
          ...round,
          checkedStepIds: exists
            ? round.checkedStepIds.filter((id) => id !== stepId)
            : [...round.checkedStepIds, stepId],
        };
      }),
    );
  }

  async function handleFollowUp(
    feedback: string,
    followUpImages: string[],
  ): Promise<boolean> {
    const history = buildFollowUpHistory(rounds);

    const latestRound = rounds[rounds.length - 1];
    const checkedTitles = latestRound
      ? latestRound.diagnosis.steps
          .filter((s) => latestRound.checkedStepIds.includes(s.id))
          .map((s) => s.title)
      : [];

    return callDiagnoseApi({
      desc: feedback || "（附上了新的测量照片，请结合前序排查继续判断）",
      tags: sessionSnapshot.selectedTags,
      imgs: followUpImages,
      history,
      checkedSteps: checkedTitles,
      skipClarify: true,
      appendRound: true,
      userFeedbackLabel: feedback || "上传了新的测量照片",
    });
  }

  function handleConfirmSaveLog(title: string, resolutionNote: string) {
    const latest = rounds[rounds.length - 1];
    if (!latest) return;

    const updated = saveLogbookEntry({
      title,
      faultInput: {
        description: sessionSnapshot.description || description,
        selectedTags: sessionSnapshot.selectedTags,
      },
      diagnosis: latest.diagnosis,
      resolutionNote,
      hadImages: sessionSnapshot.hadImages || images.length > 0,
    });
    setLogbook(updated);
    setSaveModalOpen(false);
    showToast("已保存到「我的调试经验本」！");
  }

  const latestRound = rounds[rounds.length - 1];
  const hasActiveSession = Boolean(pendingClarify) || rounds.length > 0;
  const showFullSkeleton = loading && !isFollowUpLoading;

  return (
    <div className="min-h-screen pb-14">
      <Header
        demoMode={demoMode}
        onToggleDemoMode={(next) => {
          setDemoMode(next);
          setErrorMsg(null);
          showToast(
            next
              ? "已切换到离线演示模式（免 Key 免费体验预设案例）"
              : "已切换到在线 AI 模式（实时调用云端大模型）",
          );
        }}
        logbookCount={logbook.length}
        onOpenLogbook={() => setLogbookOpen(true)}
        hasActiveSession={hasActiveSession}
        onNewSession={handleNewSession}
      />

      {toastMsg && (
        <div className="fixed right-5 bottom-5 z-40 flex items-center gap-2 rounded-2xl bg-slate-900/95 px-4 py-2.5 text-xs font-semibold text-white shadow-xl backdrop-blur-md">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        {demoMode && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200/90 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-900 shadow-2xs">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                当前处于<strong>离线演示模式</strong>：不消耗任何 API 额度，可直接体验预设案例与完整交互流程。
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDemoMode(false)}
              className="font-bold text-amber-800 underline hover:text-amber-950"
            >
              切回在线 AI
            </button>
          </div>
        )}

        <div className="grid items-start gap-6 lg:grid-cols-12">
          {/* 左侧：现代 AI 融合输入区（宽屏固定吸顶，首屏直达按钮） */}
          <div className="min-w-0 lg:sticky lg:top-22 lg:col-span-5">
            <FaultInputPanel
              description={description}
              onDescriptionChange={setDescription}
              selectedTags={selectedTags}
              onToggleTag={handleToggleTag}
              tools={tools}
              onToggleTool={handleToggleTool}
              images={images}
              onImagesChange={setImages}
              loading={loading}
              onSubmit={() => handleStartDiagnosis()}
            />
          </div>

          {/* 右侧：智能诊断 / 欢迎卡片 / 分阶段骨架屏 */}
          <div className="min-w-0 lg:col-span-7">
            {errorMsg && (
              <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50/95 p-4 text-sm text-rose-900 shadow-2xs">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                  <div className="flex-1">
                    <p className="font-bold">本次诊断未能完成</p>
                    <p className="mt-1 text-xs leading-relaxed text-rose-800 sm:text-sm">
                      {errorMsg}
                    </p>
                    {!demoMode && (
                      <button
                        type="button"
                        onClick={() => {
                          setDemoMode(true);
                          setErrorMsg(null);
                          if (description.trim().length > 0 || images.length > 0) {
                            handleStartDiagnosis(true);
                          }
                        }}
                        className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-amber-600"
                      >
                        <FlaskConical className="h-3.5 w-3.5" />
                        <span>一键切到离线演示模式立即体验</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {showFullSkeleton ? (
              <DiagnosisSkeleton />
            ) : pendingClarify ? (
              <ClarifyCard
                key={`clarify-${sessionId}`}
                clarify={pendingClarify.data}
                isDemo={pendingClarify.isDemo}
                loading={loading}
                onSubmitAnswers={handleSubmitClarification}
                onSkip={handleSkipClarification}
              />
            ) : rounds.length > 0 ? (
              <DiagnosisCard
                key={`diag-${sessionId}`}
                rounds={rounds}
                faultSnapshot={sessionSnapshot}
                loading={loading}
                onToggleStep={handleToggleStep}
                onFollowUp={handleFollowUp}
                onOpenSaveModal={() => setSaveModalOpen(true)}
                onCopySuccess={(ok) =>
                  showToast(
                    ok
                      ? "排查报告（Markdown）已复制到剪贴板！"
                      : "当前浏览器限制了剪贴板访问，可存入经验本后手动复制",
                  )
                }
              />
            ) : (
              <EmptyWorkbench
                onFillDemoCase={handleFillDemoCase}
                onRunDemoCase={handleRunDemoCase}
              />
            )}
          </div>
        </div>
      </main>

      {saveModalOpen && latestRound && (
        <SaveLogModal
          initialTitle={latestRound.diagnosis.summary}
          onConfirm={handleConfirmSaveLog}
          onClose={() => setSaveModalOpen(false)}
        />
      )}

      <LogbookDrawer
        open={logbookOpen}
        entries={logbook}
        onClose={() => setLogbookOpen(false)}
        onUpdateNote={(id, note) => {
          setLogbook(updateLogbookNote(id, note));
          showToast("解决备注已更新");
        }}
        onDelete={(id) => {
          setLogbook(deleteLogbookEntry(id));
          showToast("已删除该条调试记录");
        }}
        onCopyFeedback={(ok) => {
          if (!ok) {
            showToast("当前环境拦截了自动复制，请展开详情后手动复制");
          }
        }}
      />
    </div>
  );
}
