"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FlaskConical,
  PencilLine,
  Plus,
  Wrench,
} from "lucide-react";
import { CircuitBackdrop } from "@/components/CircuitBackdrop";
import { ClarifyCard } from "@/components/ClarifyCard";
import { DiagnosisCard, type DiagnosisRound } from "@/components/DiagnosisCard";
import {
  DiagnosisSkeleton,
  type StreamProgressState,
} from "@/components/DiagnosisSkeleton";
import { Footer } from "@/components/Footer";
import { Header, type SiteSection } from "@/components/Header";
import { HeroComposer } from "@/components/HeroComposer";
import { HomeShowcase } from "@/components/HomeShowcase";
import { KnowledgeView } from "@/components/KnowledgeView";
import { LogbookView } from "@/components/LogbookView";
import { SaveLogModal } from "@/components/SaveLogModal";
import {
  buildFollowUpHistory,
  buildRoundOneContext,
} from "@/lib/conversation";
import type { HardwareGuide } from "@/lib/knowledge";
import {
  deleteLogbookEntry,
  LOGBOOK_STORAGE_KEY,
  loadLogbook,
  loadSavedTools,
  saveLogbookEntry,
  saveTools,
  updateLogbookNote,
} from "@/lib/logbook";
import { isPages, openStudio } from "@/lib/pages";
import { getDemoResponse, DEFAULT_TOOLS, type DemoCase } from "@/lib/presets";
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

function sectionFromHash(hash: string): SiteSection {
  if (hash === "#workbench") return "workbench";
  if (hash === "#knowledge") return "knowledge";
  if (hash === "#logbook") return "logbook";
  return "home";
}

export default function DebugMateWebsitePage() {
  const [activeSection, setActiveSection] = useState<SiteSection>("home");
  const [demoMode, setDemoMode] = useState(isPages);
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
  const [editingPromptInWorkbench, setEditingPromptInWorkbench] = useState(false);

  const [loading, setLoading] = useState(false);
  const [isFollowUpLoading, setIsFollowUpLoading] = useState(false);
  const [streamState, setStreamState] = useState<StreamProgressState | null>(
    null,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; isError: boolean } | null>(null);

  const [pendingClarify, setPendingClarify] = useState<{
    data: ClarifyResponse;
    isDemo: boolean;
  } | null>(null);
  const [rounds, setRounds] = useState<DiagnosisRound[]>([]);

  const [logbook, setLogbook] = useState<LogbookEntry[]>([]);
  const [saveModalOpen, setSaveModalOpen] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const activeRequestIdRef = useRef(0);

  useEffect(() => {
    setTools(loadSavedTools());
    setLogbook(loadLogbook());
    const syncSection = () => {
      setActiveSection(sectionFromHash(window.location.hash));
      setSaveModalOpen(false);
    };
    const syncLogbook = (event: StorageEvent) => {
      if (event.key === LOGBOOK_STORAGE_KEY || event.key === null) {
        setLogbook(loadLogbook());
      }
    };
    window.addEventListener("storage", syncLogbook);
    window.addEventListener("popstate", syncSection);
    syncSection();
    return () => {
      window.removeEventListener("storage", syncLogbook);
      window.removeEventListener("popstate", syncSection);
      abortControllerRef.current?.abort();
    };
  }, []);

  function navigateTo(section: SiteSection) {
    setActiveSection(section);
    const url = new URL(window.location.href);
    url.hash = section === "home" ? "" : section;
    if (url.hash !== window.location.hash) {
      window.history.pushState(null, "", url);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function showToast(message: string, isError = false) {
    const next = { message, isError };
    setToast(next);
    setTimeout(() => {
      setToast((current) => (current === next ? null : current));
    }, isError ? 5000 : 3000);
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

  function handleNewSession(goHome = false) {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    activeRequestIdRef.current += 1;
    setLoading(false);
    setIsFollowUpLoading(false);
    setSessionId((id) => id + 1);
    setDescription("");
    setSelectedTags([]);
    setImages([]);
    setPendingClarify(null);
    setRounds([]);
    setStreamState(null);
    setErrorMsg(null);
    setEditingPromptInWorkbench(false);
    setSessionSnapshot({ description: "", selectedTags: [], hadImages: false });
    if (goHome) {
      navigateTo("home");
    }
    showToast("已开启全新排查");
  }

  function handleQuickRunCase(demoCase: DemoCase) {
    const nextTags = [...demoCase.tags];
    setDescription(demoCase.description);
    setSelectedTags(nextTags);
    setImages([]);
    setErrorMsg(null);
    setEditingPromptInWorkbench(false);
    navigateTo("workbench");
    void callDiagnoseApi({
      desc: demoCase.description,
      tags: nextTags,
      imgs: [],
      appendRound: false,
      startFreshSession: true,
    });
  }

  function handleStartFromGuide(guide: HardwareGuide) {
    const nextTags = [...guide.tags];
    setDescription(guide.promptTemplate);
    setSelectedTags(nextTags);
    setImages([]);
    setErrorMsg(null);
    setEditingPromptInWorkbench(false);
    navigateTo("workbench");
    void callDiagnoseApi({
      desc: guide.promptTemplate,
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
    requestId: number,
    payload: {
      desc: string;
      imgs: string[];
      clarificationAnswers?: ClarificationAnswer[];
      appendRound?: boolean;
      userFeedbackLabel?: string;
    },
  ): Promise<boolean> {
    if (!res.body) {
      if (requestId === activeRequestIdRef.current) {
        setErrorMsg("浏览器未收到流式响应数据，请重试。");
      }
      return false;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let finalSuccess = false;
    let reportedError = false;

    const handleBlock = (block: string) => {
      if (requestId !== activeRequestIdRef.current) return;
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
        reportedError = true;
        setErrorMsg(
          String(parsed.error ?? "流式诊断过程中出错，请重试或切换离线演示。"),
        );
      }
    };

    while (true) {
      if (requestId !== activeRequestIdRef.current) {
        await reader.cancel().catch(() => {});
        return false;
      }
      const { value, done } = await reader.read();
      if (done) break;
      if (requestId !== activeRequestIdRef.current) {
        await reader.cancel().catch(() => {});
        return false;
      }
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? "";
      for (const block of blocks) {
        if (block.trim().length > 0) {
          handleBlock(block);
        }
      }
    }

    if (buffer.trim().length > 0 && requestId === activeRequestIdRef.current) {
      handleBlock(buffer);
    }

    if (!finalSuccess && !reportedError && requestId === activeRequestIdRef.current) {
      setErrorMsg("诊断连接已中断，未收到完整结果。请重试，或切换离线演示。");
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
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    const requestId = ++activeRequestIdRef.current;

    const activeTags = payload.tags ?? selectedTags;
    const isFollowUp = Boolean(payload.appendRound);
    const effectiveDemo = isPages || (payload.overrideDemoMode ?? demoMode);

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
      const input = {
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
      };
      if (isPages) {
        if (input.images.length) {
          setErrorMsg("本地演示仅支持文字。请移除图片，或前往魔搭识图。");
          return false;
        }
        applySuccessResult(getDemoResponse(input), payload);
        return true;
      }
      const res = await fetch("/api/diagnose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify(input),
      });

      if (requestId !== activeRequestIdRef.current) {
        return false;
      }

      const contentType = res.headers.get("content-type") ?? "";
      if (res.ok && contentType.includes("text/event-stream")) {
        return await consumeSseResponse(res, requestId, payload);
      }

      const data = (await res.json()) as ApiResponse;
      if (requestId !== activeRequestIdRef.current) {
        return false;
      }

      if (!res.ok || "error" in data) {
        setErrorMsg(
          "error" in data ? data.error : "诊断请求失败，请稍后重试。",
        );
        return false;
      }

      applySuccessResult(data, payload);
      return true;
    } catch (err) {
      if (
        requestId !== activeRequestIdRef.current ||
        (err instanceof DOMException && err.name === "AbortError")
      ) {
        return false;
      }
      setErrorMsg(
        "无法连接到诊断接口，请确认网络与服务运行正常，或切换右上角“离线演示”重试。",
      );
      return false;
    } finally {
      if (requestId === activeRequestIdRef.current) {
        setLoading(false);
        setIsFollowUpLoading(false);
        setStreamState(null);
      }
    }
  }

  function handleStartDiagnosis(overrideDemo?: boolean) {
    setEditingPromptInWorkbench(false);
    navigateTo("workbench");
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

  function applyLogbookChange(
    change: () => LogbookEntry[],
    successMessage: string,
    { showFailureToast = true } = {},
  ) {
    try {
      setLogbook(change());
      showToast(successMessage);
      return true;
    } catch {
      if (showFailureToast) {
        showToast("经验本操作失败，请检查浏览器的本地存储权限或可用空间后重试。", true);
      }
      return false;
    }
  }

  function handleConfirmSaveLog(title: string, resolutionNote: string) {
    const latest = rounds[rounds.length - 1];
    if (!latest) return false;

    const saved = applyLogbookChange(
      () =>
        saveLogbookEntry({
          title,
          faultInput: {
            description: sessionSnapshot.description || description,
            selectedTags: sessionSnapshot.selectedTags,
          },
          diagnosis: latest.diagnosis,
          resolutionNote,
          hadImages: sessionSnapshot.hadImages || images.length > 0,
        }),
      "已保存到「我的经验本」！",
      { showFailureToast: false },
    );
    return saved;
  }

  const latestRound = rounds[rounds.length - 1];
  const hasActiveSession = Boolean(pendingClarify) || rounds.length > 0;
  const showFullSkeleton = loading && !isFollowUpLoading;

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        activeSection={activeSection}
        onNavigate={navigateTo}
        demoMode={demoMode}
        onToggleDemoMode={(next) => {
          if (isPages && !next) return openStudio();
          setDemoMode(next);
          setErrorMsg(null);
          showToast(
            next
              ? "已切换到离线演示模式（免 Key 免费体验预设案例）"
              : "已切换到在线 AI 模式（默认极速流式响应）",
          );
        }}
        logbookCount={logbook.length}
        hasActiveSession={hasActiveSession}
      />

      {toast && (
        <div
          role={toast.isError ? "alert" : "status"}
          className="pointer-events-none fixed inset-x-3.5 bottom-4 z-[60] flex items-center justify-center gap-2 rounded-2xl bg-slate-900/95 px-4 py-2.5 text-xs font-semibold text-white shadow-xl backdrop-blur-md sm:inset-x-auto sm:right-5 sm:bottom-5"
        >
          {toast.isError ? (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {demoMode && (
        <div className="border-b border-amber-200/80 bg-amber-50/90 px-3.5 py-2 text-xs text-amber-900 sm:px-4">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center">
            <span className="inline-flex items-center gap-1.5">
              <FlaskConical className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                {isPages ? "本地演示使用预设案例，图片识别请前往魔搭。" : "当前为离线演示模式（免 Key 免费试玩）"}
              </span>
            </span>
            <button
              type="button"
              onClick={isPages ? openStudio : () => setDemoMode(false)}
              className="shrink-0 whitespace-nowrap font-bold text-amber-800 underline hover:text-amber-950"
            >
              {isPages ? "前往魔搭诊断 ↗" : "切回在线 AI"}
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {/* 视图 1：现代大气官网首页 */}
        {activeSection === "home" && (
          <div className="lab-home px-3.5 pt-7 sm:px-6 sm:pt-16">
            <CircuitBackdrop />
            <HeroComposer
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
              onQuickRunCase={handleQuickRunCase}
            />

            <HomeShowcase
              onStartFromGuide={handleStartFromGuide}
              onOpenKnowledge={() => navigateTo("knowledge")}
            />
          </div>
        )}

        {/* 视图 2：居中专注式排错工作台（像 Perplexity / Kimi 的结果阅读体验） */}
        {activeSection === "workbench" && (
          <div className="mx-auto max-w-4xl px-3.5 pt-5 sm:px-6 sm:pt-8">
            {/* 统一置顶错误提示：无论首轮失败还是追问失败都清晰可见，支持一键切换离线演示 */}
            {errorMsg && (
              <div
                role="alert"
                className="mb-4 rounded-2xl border border-rose-200 bg-rose-50/95 p-4 text-sm text-rose-900"
              >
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
                          const retryDesc =
                            description.trim() ||
                            sessionSnapshot.description.trim();
                          if (retryDesc.length > 0 || images.length > 0) {
                            handleStartDiagnosis(true);
                          }
                        }}
                        className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-amber-600"
                      >
                        <FlaskConical className="h-3.5 w-3.5" />
                        <span>一键切到离线演示模式体验</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 若当前还没有活跃会话且没在加载，展示清爽的居中输入框 */}
            {!hasActiveSession && !showFullSkeleton ? (
              <div className="pt-4">
                <div className="mb-6 text-center">
                  <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                    排错工作台
                  </h1>
                  <p className="mt-1 text-sm text-slate-500">
                    输入故障现象或上传电路板照片，马上生成结构化排查清单
                  </p>
                </div>
                <HeroComposer
                  hideHeading
                  description={description}
                  onDescriptionChange={setDescription}
                  selectedTags={selectedTags}
                  onToggleTag={handleToggleTag}
                  tools={tools}
                  onToggleTool={handleToggleTool}
                  images={images}
                  onImagesChange={setImages}
                  speedMode={speedMode}
                  onSpeedModeChange={setSpeedMode}
                  loading={loading}
                  onSubmit={() => handleStartDiagnosis()}
                  onQuickRunCase={handleQuickRunCase}
                />
              </div>
            ) : (
              <div className="space-y-5">
                {/* 顶部精简当前问题上下文条 */}
                <div className="studio-card flex flex-col gap-3 rounded-2xl px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="font-bold text-slate-600">当前排查问题</span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        <Wrench className="h-3 w-3" />
                        {tools.length > 0 ? tools.join(" · ") : "仅目视检查"}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-sm font-semibold text-slate-900 sm:truncate">
                      {sessionSnapshot.description || "（通过现场图片发起排查）"}
                    </p>
                  </div>
                  <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:items-center">
                    <button
                      type="button"
                      onClick={() => setEditingPromptInWorkbench((v) => !v)}
                      className="inline-flex items-center justify-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-700"
                    >
                      <PencilLine className="h-3.5 w-3.5" />
                      <span>{editingPromptInWorkbench ? "收起编辑" : "修改重测"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNewSession(false)}
                      className="inline-flex items-center justify-center gap-1 rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-blue-600"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>新建排查</span>
                    </button>
                  </div>
                </div>

                {editingPromptInWorkbench && (
                  <HeroComposer
                    compact
                    description={description}
                    onDescriptionChange={setDescription}
                    selectedTags={selectedTags}
                    onToggleTag={handleToggleTag}
                    tools={tools}
                    onToggleTool={handleToggleTool}
                    images={images}
                    onImagesChange={setImages}
                    speedMode={speedMode}
                    onSpeedModeChange={setSpeedMode}
                    loading={loading}
                    onSubmit={() => handleStartDiagnosis()}
                    onQuickRunCase={handleQuickRunCase}
                  />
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
                ) : null}
              </div>
            )}
          </div>
        )}

        {/* 视图 3：硬件故障百科 */}
        {activeSection === "knowledge" && (
          <KnowledgeView onStartFromGuide={handleStartFromGuide} />
        )}

        {/* 视图 4：我的调试经验本全屏页 */}
        {activeSection === "logbook" && (
          <LogbookView
            entries={logbook}
            onUpdateNote={(id, note) =>
              applyLogbookChange(() => updateLogbookNote(id, note), "解决备注已更新")
            }
            onDelete={(id) =>
              applyLogbookChange(() => deleteLogbookEntry(id), "已删除该条调试记录")
            }
            onGoDiagnose={() => navigateTo("home")}
            onCopyFeedback={(ok) => {
              if (!ok) {
                showToast("当前环境拦截了自动复制，请展开详情后手动复制");
              }
            }}
          />
        )}
      </main>

      <Footer onNavigate={navigateTo} />

      {saveModalOpen && latestRound && (
        <SaveLogModal
          initialTitle={latestRound.diagnosis.summary}
          onConfirm={handleConfirmSaveLog}
          onClose={() => setSaveModalOpen(false)}
        />
      )}
    </div>
  );
}
