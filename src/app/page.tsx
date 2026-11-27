"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  FlaskConical,
  Sparkles,
} from "lucide-react";
import { ClarifyCard } from "@/components/ClarifyCard";
import { DiagnosisCard, type DiagnosisRound } from "@/components/DiagnosisCard";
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

type ApiResponse = (AiResult & { isDemo?: boolean }) | { error: string; code?: string };

export default function WorkbenchPage() {
  const [demoMode, setDemoMode] = useState(false);
  const [description, setDescription] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tools, setTools] = useState<string[]>([...DEFAULT_TOOLS]);
  const [images, setImages] = useState<string[]>([]);

  const [loading, setLoading] = useState(false);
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

  function handleSelectDemoCase(demoCase: DemoCase) {
    setDescription(demoCase.description);
    setSelectedTags([...demoCase.tags]);
    setImages([]);
    setErrorMsg(null);
  }

  async function callDiagnoseApi(payload: {
    desc: string;
    imgs: string[];
    history?: HistoryTurn[];
    checkedSteps?: string[];
    clarificationAnswers?: ClarificationAnswer[];
    skipClarify?: boolean;
    overrideDemoMode?: boolean;
    appendRound?: boolean;
    userFeedbackLabel?: string;
  }): Promise<boolean> {
    setLoading(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/diagnose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: payload.desc,
          selectedTags,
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
      if (payload.appendRound) {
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
        "无法连接到本地诊断接口，请确认服务正在运行，或切换右上角“离线演示模式”重试。",
      );
      return false;
    } finally {
      setLoading(false);
    }
  }

  function handleStartDiagnosis(overrideDemo?: boolean) {
    void callDiagnoseApi({
      desc: description,
      imgs: images,
      overrideDemoMode: overrideDemo,
      appendRound: false,
    });
  }

  function handleSubmitClarification(answers: ClarificationAnswer[]) {
    void callDiagnoseApi({
      desc: description,
      imgs: images,
      clarificationAnswers: answers,
      skipClarify: true,
      appendRound: false,
    });
  }

  function handleSkipClarification() {
    void callDiagnoseApi({
      desc: description,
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
        description,
        selectedTags,
      },
      diagnosis: latest.diagnosis,
      resolutionNote,
      hadImages: images.length > 0,
    });
    setLogbook(updated);
    setSaveModalOpen(false);
    showToast("已保存到「我的调试经验本」！");
  }

  const latestRound = rounds[rounds.length - 1];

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
              : "已切换到在线 AI 模式（将调用 .env.local 配置的大模型）",
          );
        }}
        logbookCount={logbook.length}
        onOpenLogbook={() => setLogbookOpen(true)}
      />

      {toastMsg && (
        <div className="fixed right-5 bottom-5 z-40 flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        {demoMode && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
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
          {/* 左侧：输入工作区 */}
          <div className="lg:col-span-5">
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
              onSelectDemoCase={handleSelectDemoCase}
            />
          </div>

          {/* 右侧：智能诊断输出区 */}
          <div className="lg:col-span-7">
            {errorMsg && (
              <div className="mb-4 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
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
                        className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-600"
                      >
                        <FlaskConical className="h-3.5 w-3.5" />
                        <span>一键切到离线演示模式立即体验</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {pendingClarify ? (
              <ClarifyCard
                clarify={pendingClarify.data}
                isDemo={pendingClarify.isDemo}
                loading={loading}
                onSubmitAnswers={handleSubmitClarification}
                onSkip={handleSkipClarification}
              />
            ) : rounds.length > 0 ? (
              <DiagnosisCard
                rounds={rounds}
                loading={loading}
                onToggleStep={handleToggleStep}
                onFollowUp={handleFollowUp}
                onOpenSaveModal={() => setSaveModalOpen(true)}
              />
            ) : (
              <section className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/80 p-8 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                  <Cpu className="h-7 w-7" />
                </div>
                <h2 className="text-base font-bold text-slate-900">
                  准备好排查你的下一块板子了吗？
                </h2>
                <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-500 sm:text-sm">
                  在左侧用大白话写下遇到的故障现象（或拖入电路板照片），我会优先给出
                  <strong className="text-slate-700">电气安全提醒</strong>、
                  <strong className="text-slate-700">原因概率排序</strong>，以及严格匹配你手头工具的
                  <strong className="text-slate-700">可勾选排查清单</strong>。
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1">
                    <Sparkles className="h-3.5 w-3.5 text-blue-500" />
                    点左侧顶部“一键案例”可 1 秒试玩
                  </span>
                </div>
              </section>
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
      />
    </div>
  );
}
