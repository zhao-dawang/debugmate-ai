"use client";

import {
  BookOpen,
  Compass,
  Cpu,
  FlaskConical,
  Home,
  Sparkles,
  Wrench,
} from "lucide-react";

export type SiteSection = "home" | "workbench" | "knowledge" | "logbook";

interface HeaderProps {
  activeSection: SiteSection;
  onNavigate: (section: SiteSection) => void;
  demoMode: boolean;
  onToggleDemoMode: (next: boolean) => void;
  logbookCount: number;
  hasActiveSession: boolean;
}

export function Header({
  activeSection,
  onNavigate,
  demoMode,
  onToggleDemoMode,
  logbookCount,
  hasActiveSession,
}: HeaderProps) {
  const navItems: Array<{
    id: SiteSection;
    label: string;
    icon: typeof Home;
    badge?: number | "dot";
  }> = [
    { id: "home", label: "首页", icon: Home },
    {
      id: "workbench",
      label: "排错工作台",
      icon: Wrench,
      badge: hasActiveSession ? "dot" : undefined,
    },
    { id: "knowledge", label: "故障百科", icon: Compass },
    {
      id: "logbook",
      label: "我的经验本",
      icon: BookOpen,
      badge: logbookCount > 0 ? logbookCount : undefined,
    },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* 网站品牌标识 */}
        <button
          type="button"
          onClick={() => onNavigate("home")}
          className="group flex items-center gap-2.5 text-left"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-600/20 transition group-hover:scale-105">
            <Cpu className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-base font-extrabold tracking-tight text-slate-900">
                DebugMate
              </span>
              <span className="hidden rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 sm:inline-block">
                AI 硬件助手
              </span>
            </div>
          </div>
        </button>

        {/* 网站主导航栏 */}
        <nav
          aria-label="主导航"
          className="order-3 flex w-full items-center justify-center gap-1 overflow-x-auto border-t border-slate-100 pt-2 md:order-2 md:w-auto md:border-t-0 md:pt-0"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition sm:text-sm ${
                  active
                    ? "bg-slate-900 text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-100/90 hover:text-slate-900"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                {item.badge === "dot" && (
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      active ? "bg-emerald-400" : "bg-blue-600"
                    }`}
                  />
                )}
                {typeof item.badge === "number" && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 font-mono text-[11px] font-bold ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-blue-50 text-blue-700"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* 右侧运行模式切换 */}
        <div className="order-2 flex items-center md:order-3">
          <div
            className="inline-flex rounded-full border border-slate-200/90 bg-slate-100/80 p-0.5 text-xs font-semibold"
            role="group"
            aria-label="运行模式切换"
          >
            <button
              type="button"
              onClick={() => onToggleDemoMode(false)}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition ${
                !demoMode
                  ? "bg-white text-blue-700 shadow-xs"
                  : "text-slate-500 hover:text-slate-900"
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span>在线 AI</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleDemoMode(true)}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 transition ${
                demoMode
                  ? "bg-amber-500 text-white shadow-xs"
                  : "text-slate-500 hover:text-slate-900"
              }`}
            >
              <FlaskConical className="h-3 w-3" />
              <span>离线演示</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
