"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, FlaskConical } from "lucide-react";
import { ClarifyCard } from "@/components/ClarifyCard";
import { DiagnosisCard, type DiagnosisRound } from "@/components/DiagnosisCard";
import {
  DiagnosisSkeleton,
  type StreamProgressState,
} from "@/components/DiagnosisSkeleton";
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
  DiagnoseMeta,
  HistoryTurn,
  LogbookEntry,
  SpeedMode,
} from "@/lib/schemas";

type ApiSuccess = AiResult & { isDemo?: boolean; meta?: DiagnoseMeta };
type ApiResponse = ApiSuccess | { error: string; code?: string };

interface SessionSnapshot {
  description: string;
  selectedTags: string[];
  hadImages: boolean;
}

export default function WorkbenchPage() {
  const [demoMode, setDemoMode] = useState(false);
  const [speedMode, setSpeedMode] = useState<SpeedMode>("fast");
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
  const [streamState, setStreamState] = useState<StreamProgressState | null>(
    null,
  );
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
    setStreamState(null);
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

  function applySuccessResult(
    data: ApiSuccess,
    payload: {
      desc: string;
      imgs: string[];
      clarificationAnswers?: ClarificationAnswer[];
      appendRound?: boolean;
      userFeedbackLabel?: string;
    },
  ) {
    const isDemo = Boolean(data.isDemo);

    if (data.mode === "clarify") {
      setPendingClarify({ data, isDemo });
      setRounds([]);
      return;
    }

    setPendingClarify(null);
    if (payload.appendRound) {
      if (payload.imgs.length > 0) {
        setSessionSnapshot((prev) => ({ ...prev, hadImages: true }));
      }
      setRounds((prev) => [
        ...prev,
        {
          roundNumber: prev.length + 1,
          isDemo,
          meta: data.meta,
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
          meta: data.meta,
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
  }

  async function consumeSseResponse(
    res: Response,
    payload: {
      desc: string;
      imgs: string[];
      clarificationAnswers?: ClarificationAnswer[];
      appendRound?: boolean;
      userFeedbackLabel?: string;
    },
  ): Promise<boolean> {
    if (!res.body) {
      setErrorMsg("浏览器未收到流式响应数据，请重试。");
      return false;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let finalSuccess = false;

    const handleBlock = (block: string) => {
      const lines = block.split(/\r?\n/);
      let eventName = "message";
      const dataLines: string[] = [];
      for (const line of lines) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (dataLines.length === 0) return;

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(dataLines.join("\n")) as Record<string, unknown>;
      } catch {
        return;
      }

      if (eventName === "status") {
        setStreamState((prev) => ({
          stage:
            (parsed.stage as StreamProgressState["stage"]) ??
            prev?.stage ??
            "connecting",
          stageLabel: String(parsed.label ?? prev?.stageLabel ?? ""),
          thinkingText: prev?.thinkingText ?? "",
          partialSummary: prev?.partialSummary,
          partialSafetyAlert: prev?.partialSafetyAlert,
          receivedChars: prev?.receivedChars ?? 0,
        }));
      } else if (eventName === "thinking") {
        const delta = String(parsed.delta ?? "");
        if (!delta) return;
        setStreamState((prev) => ({
          stage: "thinking",
          stageLabel: prev?.stageLabel || "AI 老师傅正在深度推演故障链路…",
          thinkingText: (prev?.thinkingText ?? "") + delta,
          partialSummary: prev?.partialSummary,
          partialSafetyAlert: prev?.partialSafetyAlert,
          receivedChars: prev?.receivedChars ?? 0,
        }));
      } else if (eventName === "progress") {
        setStreamState((prev) => ({
          stage: "generating",
          stageLabel: prev?.stageLabel || "正在生成结构化安全提醒与排查步骤…",
          thinkingText: prev?.thinkingText ?? "",
          partialSummary:
            typeof parsed.summary === "string"
              ? parsed.summary
              : prev?.partialSummary,
          partialSafetyAlert:
            typeof parsed.safetyAlert === "string"
              ? parsed.safetyAlert
              : prev?.partialSafetyAlert,
          receivedChars:
            typeof parsed.chars === "number"
              ? parsed.chars
              : (prev?.receivedChars ?? 0),
        }));
      } else if (eventName === "result") {
        finalSuccess = true;
        applySuccessResult(parsed as unknown as ApiSuccess, payload);
      } else if (eventName === "error") {
        setErrorMsg(
          String(parsed.error ?? "流式诊断过程中出错，请重试或切换离线演示。"),
        );
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? "";
      for (const block of blocks) {
        if (block.trim().length > 0) {
          handleBlock(block);
        }
      }
    }

    if (buffer.trim().length > 0) {
      handleBlock(buffer);
    }

    return finalSuccess;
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
    const effectiveDemo = payload.overrideDemoMode ?? demoMode;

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
    setStreamState(
      effectiveDemo
        ? null
        : {
            stage: "connecting",
            stageLabel:
              speedMode === "deep"
                ? "正在连接大模型进入深度推理…"
                : "正在以极速模式请求诊断…",
            thinkingText: "",
            receivedChars: 0,
          },
    );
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
          demoMode: effectiveDemo,
          speedMode,
          stream: !effectiveDemo,
        }),
      });

      const contentType = res.headers.get("content-type") ?? "";
      if (res.ok && contentType.includes("text/event-stream")) {
        return await consumeSseResponse(res, payload);
      }

      const data = (await res.json()) as ApiResponse;

      if (!res.ok || "error" in data) {
        setErrorMsg(
          "error" in data ? data.error : "诊断请求失败，请稍后重试。",
        );
        return false;
      }

      applySuccessResult(data, payload);
      return true;
    } catch {
      setErrorMsg(
        "无法连接到诊断接口，请确认网络与服务运行正常，或切换右上角“离线演示”重试。",
      );
      return false;
    } finally {
      setLoading(false);
      setIsFollowUpLoading(false);
      setStreamState(null);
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
              : "已切换到在线 AI 模式（默认极速流式响应）",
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
          {/* 左侧：现代 AI 融合输入区（宽屏吸顶，首屏直达按钮） */}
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
              speedMode={speedMode}
              onSpeedModeChange={(next) => {
                setSpeedMode(next);
                showToast(
                  next === "fast"
                    ? "已切换⚡极速模式（约 2~3 秒出结果，省约 70% Token）"
                    : "已切换🧠深度模式（启用推理链分析复杂疑难故障）",
                );
              }}
              loading={loading}
              onSubmit={() => handleStartDiagnosis()}
            />
          </div>

          {/* 右侧：智能诊断 / 欢迎卡片 / 实时流式进度 */}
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
              <DiagnosisSkeleton
                speedMode={speedMode}
                streamState={streamState}
              />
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
