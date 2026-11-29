"use client";

import { ExternalLink } from "lucide-react";
import type { SiteSection } from "./Header";

interface FooterProps {
  onNavigate: (section: SiteSection) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="mt-12 border-t border-slate-200/70 bg-white/60 sm:mt-16">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2.5 px-3.5 py-5 text-xs text-slate-400 sm:gap-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold text-slate-600">DebugMate</span>
          <span>·</span>
          <button
            type="button"
            onClick={() => onNavigate("knowledge")}
            className="hover:text-slate-700"
          >
            故障百科
          </button>
          <button
            type="button"
            onClick={() => onNavigate("logbook")}
            className="hover:text-slate-700"
          >
            我的经验本
          </button>
          <a
            href="https://github.com/zhao-dawang/debugmate-ai"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 hover:text-blue-600"
          >
            <span>GitHub</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        <span className="text-[11px]">
          ⚠️ 建议仅供参考，高压/大电流板卡操作前请严格遵守电气安全规范
        </span>
      </div>
    </footer>
  );
}
