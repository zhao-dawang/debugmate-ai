---
domain:
- multi-modal
tags:
- productivity-tool
- hardware-debugging
sdk: docker
app_port: 7860
license: Apache License 2.0
---

# 硬件调试 AI 助手 · DebugMate

> 一款面向硬件调试、焊接返修与电路板排查场景的 **多模态 AI 结构化诊断工作台**。  
> 不做“套壳聊天框”，而是把一线硬件调试经验沉淀为 **安全优先、匹配手头工具、可勾选跟进、可沉淀经验本** 的工程化 AI 应用。
>
> 🌐 **在线体验（魔搭创空间，国内免翻墙）**：https://modelscope.cn/studios/zyynoah/debugmate-ai

---

## ✨ 为什么做这个项目？（核心亮点）

在真实的硬件调试现场（电源上电、板卡焊接、串口联调、外设驱动），直接问通用聊天机器人往往有四个痛点：回答是一大坨纯文字没法一步步照着测、容易推荐你手头根本没有的昂贵仪器（如示波器）、描述太简略时直接瞎猜、以及缺乏电气安全警示。

**DebugMate** 针对这些痛点做了 7 项核心工程设计：

1. **极简四分区现代 AI 官网体验 + 全端移动端适配**  
   拆分为「首页 / 排错工作台 / 故障百科（8 篇高频硬件速查）/ 我的经验本」四大分区。手机端深度适配 `390px` 窄屏零横向溢出，单入口「传图 / 附新照片」点击后弹出底部「**相机（后置直拍） / 相册**」选择面板，兼容 `20MB` 手机高像素原图、HEIC/空 MIME 并自动压缩至 `≤1280px` JPG，兼顾工位单手拍板子与桌面端 `Ctrl+V` / 拖拽体验。
2. **⚡极速 / 🧠深度双模式路由 + SSE 流式抢先安全提醒**  
   针对推理型模型默认长思考导致首屏慢、Token 消耗高的问题，默认开启「⚡极速模式」（显式关闭冗余隐藏思考并控制输出上限，响应压至约 `2~3s` 且节省约 `70%` Token），疑难电路可随时切「🧠深度模式」实时展示推演思路；全链路接入 SSE 流式传输与增量 JSON 预览，生成未完成前即可抢先弹出电气安全提醒，卡片底部展示真实耗时与 Token 消耗。
3. **严格结构化输出 + 自动格式纠错（Structured Output + Zod）**  
   强制大模型返回经过 `Zod` 校验的结构化 JSON：⚡**安全提醒** → 🔍**原因概率排序（高/中/低）** → ✅**可勾选逐步排查清单**（含所需工具、正常参考值、异常指向）。若模型偶发返回非合法 JSON，服务端自动触发 1 次纠错重试，保障前端零白屏。
4. **手头工具约束 & 防引脚幻觉纪律**  
   勾选一次工作台工具（默认万用表 + 电烙铁，浏览器长期记忆），AI 严格只基于已有工具给出实操步骤；面对不确定芯片引脚号时禁止编造，强制提示核对芯片丝印与官方 Datasheet。
5. **最多 1 轮温和反问（Anti-Loop Clarification）**  
   输入极度简略（如仅写“板子坏了”）时，AI 先弹出 2～3 个带选项和“其他（自己填）”的关键追问，且通过服务端硬约束保证**最多只追问 1 轮**，并提供“跳过追问”出口，绝不把用户困在问答死循环里。
6. **多轮测量反馈闭环 & 本地调试经验本**  
   每勾选完排查步骤，可填报实际测得电压/通断现象或附新照片，AI 携带前序上下文与已完成步骤动态收窄故障范围；排查完成后一键存入浏览器本地经验本（支持搜索、编辑最终解决备注、一键导出 Markdown，且不持久化大体积原图防止爆配额）。
7. **模型可热切换 + 密钥安全隔离 + 离线演示模式**  
   后端采用 OpenAI 兼容协议封装（API Key 仅存在于服务端环境变量），修改 3 个配置即可在 **DeepSeek (`deepseek-flash`) / 智谱 (`glm-4v-flash`) / 阿里云百炼** 间无缝切换；内置 IP 滑动窗口限流、请求取消防竞态与免 Key 离线演示模式，公开展示安全可控。

---

## 🏗️ 系统架构

```mermaid
flowchart LR
    U["用户浏览器<br/>自由描述 + 手机相机/相册压缩(≤1280px) + 工具记忆"] -->|POST /api/diagnose| R["Next.js Route Handler<br/>4MB 体积拦截 + Zod 校验 + IP 限流"]
    R -->|demoMode=true| D["离线演示引擎<br/>presets.ts 预设案例"]
    R -->|demoMode=false| C["Pluggable AI Client<br/>极速/深度双路由 + SSE 流式 + JSON 纠错重试"]
    C -->|HTTPS + Base64 Vision + JSON Mode| M["大模型平台<br/>DeepSeek / 智谱 / 百炼"]
    R -->|SSE 实时预览 + Structured JSON| UI["四分区 AI 官网<br/>首页 / 排错工作台 / 故障百科 / 经验本"]
    UI <-->|纯文字 JSON| LS["localStorage<br/>我的调试经验本 + Markdown 导出"]
```

---

## 🛠️ 技术栈

- **框架与语言**：Next.js 15 (App Router) + React 19 + TypeScript
- **样式与图标**：Tailwind CSS v4 + Lucide React
- **大模型与校验**：`openai` SDK（兼容 DeepSeek / 智谱 / 阿里云百炼）+ `zod`
- **自动化测试**：Vitest（44 项单元与接口集成测试，覆盖 Schema 校验、Prompt 工具约束、Fast/Deep 双模式路由、SSE 流式增量预览与中断保护、硬件故障百科检索、JSON 纠错重试、多轮上下文保留、错误映射、IP 限流、API 集成、手机相机图片兼容与本地经验本）

---

## 🚀 本地快速启动

> 环境要求：Node.js 20+（推荐 24）、`pnpm`

```bash
# 1. 安装依赖（国内网络可加 --registry=https://registry.npmmirror.com 提速）
pnpm install

# 2. 复制环境变量模板并填入你的 API Key
cp .env.example .env.local
# 打开 .env.local，将 AI_API_KEY 替换为你的 DeepSeek Key
# （即使暂不填 Key，也可以打开网页右上角“离线演示”直接体验完整功能！）

# 3. 启动本地开发服务器
pnpm dev
```

浏览器访问 `http://localhost:3000` 即可使用。

### 常用开发命令

```bash
pnpm test       # 运行全部单元测试与接口集成测试
pnpm typecheck  # 运行 TypeScript 严格类型检查
pnpm build      # 执行生产构建
```

---

## 🔄 如何切换其他大模型（含免费额度方案）

只需修改 `.env.local` 中的 3 行配置，无需改任何业务代码：

| 平台 | `AI_BASE_URL` | 推荐识图模型 `AI_MODEL` | 说明 |
| :--- | :--- | :--- | :--- |
| **DeepSeek（默认）** | `https://api.deepseek.com` | `deepseek-flash` | 原生支持文字+看图+JSON 模式，晚间/周末半价，性价比高 |
| **智谱开放平台** | `https://open.bigmodel.cn/api/paas/v4` | `glm-4v-flash` | 国内直连，官方提供免费调用额度，适合公开 Demo |
| **阿里云百炼** | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-vl-plus` | 国内直连，新用户赠免费 Token 额度（建议开启用完即停） |

---

## ☁️ 上线部署指南（国内可直连 & 海外双路径）

### 路径 A：部署到阿里魔搭创空间（推荐，国内面试官免翻墙直连）
本项目根目录已内置多阶段精简 `Dockerfile`（默认监听魔搭标准端口 `7860`）以及 GitHub Actions 自动化流水线（[ci-and-sync-modelscope.yml](.github/workflows/ci-and-sync-modelscope.yml)）：
1. 在魔搭社区创建 Docker 类型创空间，在创空间「设置 → 明文/密文变量」中配置 `AI_BASE_URL`、`AI_MODEL`、`RATE_LIMIT_MAX_PER_HOUR` 和密文 `AI_API_KEY`；
2. 在 GitHub 仓库「Settings → Secrets and variables → Actions」新增加密密钥 `MODELSCOPE_TOKEN`（填入魔搭访问令牌）；
3. 以后每次推送代码到 GitHub `main` 分支，GitHub Actions 会自动执行 **Typecheck → 44 项测试 → Linux Standalone 构建**，全部通过后自动同步代码至魔搭 `master`（随后在魔搭「空间管理」点击一次「重新部署」即可刷新线上容器）。

### 路径 B：部署到 Vercel（GitHub 一键自动部署）
1. 在 [Vercel](https://vercel.com) 导入本 GitHub 仓库；
2. 在 Project Settings → Environment Variables 中填入 `AI_API_KEY`、`AI_BASE_URL`、`AI_MODEL`；
3. 点击 Deploy 即可自动上线，后续每次 `git push` 自动触发重新部署。

---

## 📚 配套学习文档

- 设计说明书：[docs/superpowers/specs/2026-11-27-hardware-debug-assistant-design.md](docs/superpowers/specs/2026-11-27-hardware-debug-assistant-design.md)
- 0 基础成长词典与面试复盘：[LEARNING_LOG.md](LEARNING_LOG.md)
