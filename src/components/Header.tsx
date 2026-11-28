"use client";

import { BookOpen, Cpu, FlaskConical, Plus, Sparkles } from "lucide-react";

interface HeaderProps {
  demoMode: boolean;
  onToggleDemoMode: (next: boolean) => void;
  logbookCount: number;
  onOpenLogbook: () => void;
  hasActiveSession: boolean;
  onNewSession: () => void;
}

export function Header({
  demoMode,
  onToggleDemoMode,
  logbookCount,
  onOpenLogbook,
  hasActiveSession,
  onNewSession,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/75 bg-white/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/20">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-[17px]">
                硬件调试 AI 助手
              </h1>
              <span className="rounded-full border border-blue-200/80 bg-blue-50/80 px-2 py-0.5 font-mono text-[11px] font-semibold text-blue-700">
                DebugMate
              </span>
            </div>
            <p className="text-xs text-slate-500">
              安全优先 · 匹配手头工具 · 结构化硬件排查工作台
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          {hasActiveSession && (
            <button
              type="button"
              onClick={onNewSession}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>新建排查</span>
            </button>
          )}

          <div
            className="inline-flex rounded-xl border border-slate-200/90 bg-slate-100/80 p-1 text-xs font-medium"
            role="group"
            aria-label="运行模式切换"
          >
            <button
              type="button"
              onClick={() => onToggleDemoMode(false)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 transition ${
                !demoMode
                  ? "bg-white text-blue-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>在线 AI</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleDemoMode(true)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 transition ${
                demoMode
                  ? "bg-amber-500 text-white shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              <span>离线演示</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenLogbook}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-700 sm:text-sm"
          >
            <BookOpen className="h-4 w-4 text-blue-600" />
            <span>我的经验本</span>
            <span className="rounded-full bg-blue-50 px-1.5 py-0.5 font-mono text-xs font-bold text-blue-700">
              {logbookCount}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
