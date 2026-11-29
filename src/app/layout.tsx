import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "硬件调试 AI 助手 · DebugMate",
  description:
    "面向硬件调试与电子维修场景的 AI 故障排查助手：自由描述或拍照上传，生成安全优先、匹配手头工具的结构化排查清单，并沉淀本地调试经验本。",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased selection:bg-blue-100 selection:text-blue-900">
        {children}
      </body>
    </html>
  );
}
