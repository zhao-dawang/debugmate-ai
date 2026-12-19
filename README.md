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

# DebugMate

一个面向硬件调试场景的网页工具。支持文字描述和拍照上传电路板/元件图片，按手头实际有的仪器生成排查步骤，并记录排错笔记。

在线体验（魔搭创空间）：https://modelscope.cn/studios/zyynoah/debugmate-ai

## 背景

实习做硬件调试时，经常遇到上电发烫、电压异常或通信不通的情况。直接问通用大模型有几个不顺手的地方：回答往往是一大段散文、容易建议用我工位上没有的仪器（比如示波器），或者在描述很简短时直接猜原因。

这个项目把排查流程固定成了结构化步骤：先给断电/防短路提示，再按可能性列出检查项，每一步只用用户勾选过的工具，测完后可以把实际电压填进去继续缩小范围。

## 主要功能

- **多模态诊断与手机拍照**：支持桌面粘贴/拖拽图片，手机端点击传图后会弹出「相机 / 相册」选项；前端先用 Canvas 把大图压缩到 1280px 以内再上传，控制流量和识图成本。
- **极速与深度两种模式**：之前上线发现默认推理模型响应偏慢（10～20 秒），排查是隐藏思考链占了大部分输出 Token。后来改成默认极速模式（关闭隐藏思考，通常 2～3 秒返回），复杂故障可以切深度模式看推理过程；同时用 SSE 流式传输，未生成完前先显示安全提醒。
- **工具约束与限 1 轮反问**：记住用户手头拥有的工具（默认万用表和电烙铁）；当输入过于简短时，最多反问 1 轮关键信息，也可以直接跳过。
- **本地经验本与故障百科**：排查结束后可以把文字记录存进浏览器 `localStorage`（不存原图防占满空间），支持搜索和导出 Markdown；附带 8 篇常见硬件故障速查。
- **离线演示模式**：没有配置 API Key 时可以切到离线演示模式，正常查看完整交互流程。

## 技术栈

- Next.js 15 (App Router) / React 19 / TypeScript / Tailwind CSS v4
- `openai` SDK（兼容 DeepSeek、智谱、阿里云百炼）+ `zod` 响应校验与失败自动重试
- Vitest 单元测试与接口集成测试，另附本机浏览器交互回归
- Docker 单容器部署 + GitHub Actions 自动测试与同步

## 本地运行

需要 Node.js 20+ 和 `pnpm`：

```bash
pnpm install
cp .env.example .env.local
# 在 .env.local 填入 AI_API_KEY（不填也可使用离线演示模式）
pnpm dev
```

打开 `http://localhost:3000`。

常用命令：

```bash
pnpm test       # 运行单元测试与接口集成测试
pnpm typecheck  # TypeScript 类型检查
pnpm build      # 生产构建
```

浏览器交互回归（Node 22+、本机 Chrome/Chromium）：先运行完整版 `pnpm dev`，再在另一个终端执行 `node scripts/functional-check.mjs 3000`（端口可改；必要时用 `CHROME_BIN` 指定浏览器）。脚本使用临时浏览器，离线案例请求指向本机，在线诊断的中断和 503 使用模拟响应，不需要模型密钥。覆盖取消、服务报错，以及经验本保存失败后重试、备注持久化和跨标签同步。

静态版可用本机服务器将 `out/` 挂载到 `/debugmate-ai/`，运行 `node scripts/functional-check.mjs 3000 --pages`；不访问在线工作室。加 `--mobile` 可用 390px 的触屏视口复测。访客回归另外验证首屏操作、异常不跳步、复查、历史及保存；在线服务错误使用模拟响应。

排查报告先显示安全说明和下一项检查，可标记结果或稍后补充实测。发现异常时不推荐跳到后续步骤；回看已记录的步骤可重新检查，经验本和 Markdown 只保存真实标记，不补填读数。

## 切换模型平台

修改 `.env.local` 中的三项配置即可切换兼容 OpenAI 协议的模型服务：

| 平台 | `AI_BASE_URL` | 推荐模型 `AI_MODEL` |
| :--- | :--- | :--- |
| DeepSeek（默认） | `https://api.deepseek.com` | `deepseek-flash` |
| 智谱开放平台 | `https://open.bigmodel.cn/api/paas/v4` | `glm-4v-flash` |
| 阿里云百炼 | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-vl-plus` |

## 部署

仓库包含两阶段 `Dockerfile`（监听 `7860` 端口）和 `.github/workflows/ci-and-sync-modelscope.yml`：

- **魔搭创空间**：创建 Docker 空间，在空间环境变量中配置 `AI_API_KEY`、`AI_BASE_URL`、`AI_MODEL`。如需推送 `main` 自动同步魔搭，可在 GitHub Secrets 添加 `MODELSCOPE_TOKEN`。
- **Vercel**：导入仓库并填入上述环境变量即可部署。

## 相关文档

- 设计文档：[docs/superpowers/specs/2026-11-27-hardware-debug-assistant-design.md](docs/superpowers/specs/2026-11-27-hardware-debug-assistant-design.md)
- 开发笔记：[LEARNING_LOG.md](LEARNING_LOG.md)

## GitHub Pages 静态版

公开入口 https://zhao-dawang.github.io/debugmate-ai/ 。推送到 main 后，GitHub Actions 运行测试并构建完整版与静态版，通过后发布静态产物。也可在 Actions 中选择 main 手动重跑。旧 static-frontend 和 gh-pages 分支仅保留历史版本。

静态构建在仓库根目录设置 NEXT_PUBLIC_PAGES=true 后运行 pnpm build，产物为 out。演示使用浏览器内的预设案例。在线功能跳转魔搭原站。

## 魔搭自动部署

推送 main 或在 Actions 手动运行 main 的工作流后，CI 检查通过即分别发布 Pages 和魔搭。魔搭任务使用仓库 Actions Secret `MODELSCOPE_TOKEN`，仅允许当前免费 CPU Docker 规格。任务将 main 快进推送到 `zyynoah/debugmate-ai` 的 master，调用部署接口并等待新实例运行。若两端分支分叉，先检查并合并魔搭上的独立改动，再重新运行。平台闲置休眠仍然适用。
