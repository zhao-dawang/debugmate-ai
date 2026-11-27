# DebugMate (硬件调试 AI 助手) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and verify v1 MVP of **DebugMate (硬件调试 AI 助手)** — a Next.js + TypeScript full-stack web app with structured hardware troubleshooting checklists, multimodal image input, max-1-round clarification, interactive measurement follow-ups, local debugging logbook, Git/GitHub setup, and China-accessible deployment readiness.

**Architecture:** Single-repository Next.js (App Router) + TypeScript + Tailwind CSS application inside `d:\agent.deepseek\Gemini\AI应用开发\debugmate-ai`. All AI calls stay server-side inside `POST /api/diagnose` using an OpenAI-compatible client (defaulting to DeepSeek `deepseek-flash` via `.env.local`), validated end-to-end with Zod schemas, paired with client-side image compression and `localStorage` persistence for user tools and troubleshooting logs.

**Tech Stack:** Next.js (App Router, `output: "standalone"`), React, TypeScript, Tailwind CSS, `openai` SDK, `zod`, `lucide-react`, `vitest`, `pnpm` (Windows PowerShell safe).

**Spec:** `docs/superpowers/specs/2026-11-27-hardware-debug-assistant-design.md`

## Global Constraints

- Working directory: `d:\agent.deepseek\Gemini\AI应用开发\debugmate-ai` (dedicated standalone Git repo).
- Package manager: **MUST use `pnpm`** (本机 PowerShell 执行策略禁止 `npm.ps1`; Node v24.20.0, pnpm 11.7.0, Git 2.55.0 verified).
- AI provider defaults: `AI_BASE_URL=https://api.deepseek.com`, `AI_MODEL=deepseek-flash`, `AI_API_KEY` stored ONLY in `.env.local` (gitignored, NEVER exposed to client or committed).
- Vision & JSON contract: `deepseek-flash` via OpenAI Chat Completions with `image_url` (`data:image/...;base64,...`, max 2 images, client-compressed to long edge `<= 1280px`, JPEG quality `0.8`, total request body `<= 4MB`) and `response_format: { type: "json_object" }`, `max_tokens: 2048`.
- Clarification rule: At most **1 clarification round** per diagnosis (`mode: "clarify"` forbidden when `skipClarify === true`, `history.length > 0`, or `clarificationAnswers.length > 0`); every clarify question provides selectable options plus custom user text.
- Safety & anti-hallucination rule: Every diagnosis prioritizes electrical safety alerts first, strictly matches user's selected tools (`tools`), and forbids fabricating uncertain chip pin numbers (must instruct checking silkscreen/datasheet).
- Logbook storage: Browser `localStorage` under key `debugmate_logbook_v1`; NEVER persist raw Base64 image strings in `localStorage` (store `hadImages: boolean` only).
- Language & pedagogy: All user-facing UI text, errors, `README.md`, and `LEARNING_LOG.md` are clear, beginner-friendly Chinese.

## Review Focus

1. **Oversized/invalid uploads or >4MB payloads**: Reject non-image files and >2 images on client; enforce `<= 4MB` body size (`413`) and valid `data:image/(jpeg|png|webp);base64,` format (`400`) on `POST /api/diagnose` (pinned in Task 1 & Task 3 tests).
2. **Malformed JSON or illegal repeat `clarify` from LLM**: Strip stray markdown fences, validate via Zod, perform at most 1 repair retry, and block/retry if LLM returns `clarify` when `skipClarify`, `history`, or `clarificationAnswers` is present (pinned in Task 2 tests).
3. **Missing/invalid API key, 401/402/429, or upstream timeout**: Never leak API keys or raw stack traces; map to friendly Chinese errors suggesting Demo Mode or config check (pinned in Task 2 & Task 3 tests).
4. **Corrupted or unavailable `localStorage` & accidental Base64 image persistence**: `logbook.ts` returns safe empty fallback on malformed JSON or storage errors, and strips/omits raw image strings on save (pinned in Task 4 tests).
5. **Follow-up round with checked steps + measurement (or image-only input)**: Accepting image-only diagnosis (`description: ""`, `images: [validDataUrl]`) and follow-up turns carrying `history` + `checkedSteps` without resetting context or triggering re-clarification (pinned in Task 1, Task 2, & Task 3 tests).

---

## File Structure

- `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `vitest.config.ts`, `.gitignore`, `.env.example` — project scaffold & config.
- `src/lib/schemas.ts` — Zod schemas & TypeScript types for requests, responses, tools, and logbook entries.
- `src/lib/presets.ts` — quick tags, workbench tool definitions, 3 one-click demo cases, and deterministic Demo Mode response resolver.
- `src/lib/prompt.ts` — system prompt & multimodal user message builder with tool constraints and anti-loop rules.
- `src/lib/ai-client.ts` — pluggable OpenAI-compatible client wrapper, JSON validation + 1 repair retry, Chinese error classification.
- `src/lib/rate-limit.ts` — configurable in-memory sliding-window per-IP rate limiter.
- `src/app/api/diagnose/route.ts` — Next.js App Router `POST` handler wiring payload check, rate limit, validation, demo mode, and AI client.
- `src/lib/logbook.ts` — `localStorage` persistence for `debugmate_logbook_v1` & `debugmate_tools_v1`, keyword search, Markdown export.
- `src/lib/image-compress.ts` — browser Canvas compressor (`<= 1280px`, JPEG `0.8`) and file validator.
- `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx` — root shell and responsive workbench state orchestrator.
- `src/components/Header.tsx`, `FaultInputPanel.tsx`, `ClarifyCard.tsx`, `DiagnosisCard.tsx`, `SaveLogModal.tsx`, `LogbookDrawer.tsx` — focused UI components.
- `Dockerfile`, `.dockerignore`, `README.md`, `LEARNING_LOG.md` — dual-path deployment (ModelScope Studio / Vercel) and portfolio/learning docs.

---

### Task 1: Project Scaffold, Config, Schemas & Presets

**Prerequisite (Guided with 小y before first commit):** Configure global `git user.name` & `git user.email`, run `git init` inside `d:\agent.deepseek\Gemini\AI应用开发\debugmate-ai`, and connect her GitHub remote repo.

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `vitest.config.ts`, `.gitignore`, `.env.example`
- Create: `src/lib/schemas.ts`
- Create: `src/lib/presets.ts`
- Test: `tests/schemas-and-presets.test.ts`

**Interfaces:**
- Consumes: `zod`
- Produces (`src/lib/schemas.ts`):
  - `DiagnoseRequestSchema`, `type DiagnoseRequest`
  - `ClarifyQuestionSchema`, `ClarifyResponseSchema`, `type ClarifyResponse`
  - `ProbableCauseSchema`, `TroubleshootStepSchema`, `DiagnoseResponseSchema`, `type DiagnoseResponse`
  - `AiResultSchema`, `type AiResult` (discriminated union on `mode: "clarify" | "diagnose"`)
  - `LogbookEntrySchema`, `type LogbookEntry`
  - `IMAGE_DATA_URL_REGEX`, `MAX_IMAGES = 2`, `MAX_DESCRIPTION_LENGTH = 2000`, `MAX_BODY_BYTES = 4 * 1024 * 1024`
- Produces (`src/lib/presets.ts`):
  - `QUICK_TAGS: readonly string[]` (8 spec tags)
  - `AVAILABLE_TOOLS: readonly string[]` (`["万用表", "电烙铁", "可调直流电源", "示波器", "逻辑分析仪", "USB转TTL模块"]`)
  - `DEFAULT_TOOLS: readonly string[]` (`["万用表", "电烙铁"]`)
  - `DEMO_CASES: readonly DemoCase[]` (3 spec cases: 5V上电发烫不亮, 串口收不到数据, 步进电机嗡嗡抖动)
  - `getDemoResponse(req: DiagnoseRequest): AiResult & { isDemo: true }`

- [ ] **Step 1: Initialize project config files and install dependencies**
  Create `package.json` (scripts: `dev`, `build`, `start`, `typecheck`, `test`), `tsconfig.json` (`@/*` -> `./src/*`), `next.config.ts` (`output: "standalone"`, `images: { unoptimized: true }`), `postcss.config.mjs` (`@tailwindcss/postcss`), `vitest.config.ts`, `.gitignore` (explicitly ignoring `.env*` except `!.env.example`, `node_modules`, `.next`), and `.env.example` (`AI_API_KEY`, `AI_BASE_URL=https://api.deepseek.com`, `AI_MODEL=deepseek-flash`, `RATE_LIMIT_MAX_PER_HOUR=20`, plus commented Zhipu `GLM-4V-Flash` and Bailian examples).
  Run: `pnpm install`
  Expected: `pnpm-lock.yaml` generated with 0 errors.

- [ ] **Step 2: Write failing tests in `tests/schemas-and-presets.test.ts`**
  ```ts
  import { describe, expect, it } from "vitest";
  import { DiagnoseRequestSchema, AiResultSchema } from "@/lib/schemas";
  import { DEMO_CASES, DEFAULT_TOOLS, QUICK_TAGS, getDemoResponse } from "@/lib/presets";

  describe("DiagnoseRequestSchema", () => {
    it("accepts image-only diagnosis with empty description", () => {
      const parsed = DiagnoseRequestSchema.safeParse({
        description: "   ",
        images: ["data:image/jpeg;base64,AAAA"],
        tools: ["万用表"],
      });
      expect(parsed.success).toBe(true);
    });

    it("rejects empty description with no images", () => {
      const parsed = DiagnoseRequestSchema.safeParse({ description: "  ", images: [] });
      expect(parsed.success).toBe(false);
    });

    it("rejects more than 2 images or non-image data URLs", () => {
      const tooMany = DiagnoseRequestSchema.safeParse({
        description: "test",
        images: ["data:image/png;base64,A", "data:image/png;base64,B", "data:image/png;base64,C"],
      });
      const badMime = DiagnoseRequestSchema.safeParse({
        description: "test",
        images: ["data:application/pdf;base64,AAAA"],
      });
      expect(tooMany.success).toBe(false);
      expect(badMime.success).toBe(false);
    });
  });

  describe("presets & Demo Mode", () => {
    it("exports 3 demo cases, 8 quick tags, and default tools", () => {
      expect(DEMO_CASES).toHaveLength(3);
      expect(QUICK_TAGS).toHaveLength(8);
      expect(DEFAULT_TOOLS).toEqual(["万用表", "电烙铁"]);
    });

    it("returns clarify for overly vague first input, then diagnose when skipClarify or answered", () => {
      const vague = getDemoResponse({
        description: "板子坏了",
        selectedTags: [],
        tools: ["万用表"],
        images: [],
        history: [],
        checkedSteps: [],
        clarificationAnswers: [],
        skipClarify: false,
        demoMode: true,
      });
      expect(vague.mode).toBe("clarify");
      expect(AiResultSchema.safeParse(vague).success).toBe(true);

      const skipped = getDemoResponse({
        description: "板子坏了",
        selectedTags: [],
        tools: ["万用表"],
        images: [],
        history: [],
        checkedSteps: [],
        clarificationAnswers: [],
        skipClarify: true,
        demoMode: true,
      });
      expect(skipped.mode).toBe("diagnose");
      expect(AiResultSchema.safeParse(skipped).success).toBe(true);
    });
  });
  ```

- [ ] **Step 3: Run test to verify it fails**
  Run: `pnpm test tests/schemas-and-presets.test.ts`
  Expected: FAIL with module not found (`@/lib/schemas`).

- [ ] **Step 4: Implement `src/lib/schemas.ts` and `src/lib/presets.ts`**
  - In `src/lib/schemas.ts`: define exact schemas matching Spec §5.2 & §5.3 (`DiagnoseRequestSchema` defaulting optional arrays/booleans and refining `description.trim().length > 0 || images.length > 0`; `ClarifyResponseSchema` requiring 1–3 questions with ≥2 options; `DiagnoseResponseSchema` requiring non-empty `summary`, `safetyAlerts`, `probableCauses`, `steps`, `nextPromptHint`; `LogbookEntrySchema` strictly disallowing base64 image fields and storing `hadImages: z.boolean()`).
  - In `src/lib/presets.ts`: define exact 8 `QUICK_TAGS`, 6 `AVAILABLE_TOOLS`, `DEFAULT_TOOLS`, 3 `DEMO_CASES` from Spec §5.1, and `getDemoResponse(req)` which returns `mode: "clarify"` only when first-turn description is very short (`< 10` chars, no tags, no images, not skipped, no history/clarificationAnswers) and returns rich, tool-aware `mode: "diagnose"` responses matching keywords (5V发烫 / 串口 / 步进电机 / follow-up / generic fallback).

- [ ] **Step 5: Run tests & typecheck to verify pass**
  Run: `pnpm test tests/schemas-and-presets.test.ts && pnpm typecheck`
  Expected: All tests PASS, 0 TypeScript errors.

- [ ] **Step 6: Verify `.gitignore` protects `.env.local` and commit**
  Run: `git check-ignore -v .env.local` (Expected: matched by `.gitignore`), then:
  ```bash
  git add .gitignore .env.example package.json pnpm-lock.yaml tsconfig.json next.config.ts postcss.config.mjs vitest.config.ts docs/ src/lib/schemas.ts src/lib/presets.ts tests/schemas-and-presets.test.ts
  git commit -m "feat: initialize DebugMate scaffold, Zod schemas, and demo presets"
  ```

---

### Task 2: Hardware Prompt Builder, Pluggable AI Client & Rate Limiter

**Files:**
- Create: `src/lib/prompt.ts`
- Create: `src/lib/ai-client.ts`
- Create: `src/lib/rate-limit.ts`
- Test: `tests/ai-client.test.ts`
- Test: `tests/rate-limit.test.ts`

**Interfaces:**
- Consumes: `DiagnoseRequest`, `AiResult`, `AiResultSchema` from `src/lib/schemas.ts`; `openai` SDK.
- Produces (`src/lib/prompt.ts`):
  - `canAllowClarify(req: DiagnoseRequest): boolean`
  - `buildSystemPrompt(req: DiagnoseRequest): string`
  - `buildUserMessageContent(req: DiagnoseRequest): string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>`
- Produces (`src/lib/ai-client.ts`):
  - `class AiServiceError extends Error { readonly status: number; readonly code: string; readonly userMessage: string }`
  - `type AiConfig = { apiKey: string; baseURL: string; model: string; timeoutMs?: number }`
  - `loadAiConfig(env?: Record<string, string | undefined>): AiConfig`
  - `stripJsonFences(raw: string): string`
  - `diagnoseWithAi(req: DiagnoseRequest, deps?: { config?: AiConfig; createCompletion?: CompletionFn }): Promise<AiResult>`
- Produces (`src/lib/rate-limit.ts`):
  - `createRateLimiter(opts: { maxRequests: number; windowMs: number }): { check(key: string, now?: number): { allowed: boolean; remaining: number; retryAfterSec: number } }`

- [ ] **Step 1: Write failing tests in `tests/ai-client.test.ts` and `tests/rate-limit.test.ts`**
  Test cases in `tests/ai-client.test.ts`:
  - `buildSystemPrompt` embeds user's `tools`, explicitly forbids recommending unowned tools, forbids fabricating uncertain chip pinouts (requires checking silkscreen/datasheet), mentions JSON schema keys, and forbids `clarify` mode when `canAllowClarify(req)` is `false`.
  - `buildUserMessageContent` attaches `image_url` entries when `images` are present and includes `checkedSteps`, `history`, and `clarificationAnswers` on follow-up turns.
  - `diagnoseWithAi` parses valid JSON (including markdown-fenced ` ```json ... ``` `), calls `response_format: { type: "json_object" }` and `max_tokens: 2048`.
  - `diagnoseWithAi` performs **1 automatic repair retry** when the first response is malformed JSON OR illegally returns `mode: "clarify"` when `skipClarify: true` / `history.length > 0`, succeeding on the second response, and throws `AiServiceError` (status `502`) if retry also fails.
  - `diagnoseWithAi` maps missing key (`503`), upstream `401` (`401`), `402` (`402`), `429` (`429`), and timeout (`504`) into friendly Chinese `userMessage` without leaking the API key string.
  Test cases in `tests/rate-limit.test.ts`:
  - Allows up to `maxRequests` within `windowMs`, blocks the `(maxRequests + 1)`th request with `retryAfterSec > 0`, and allows again once `now` advances past `windowMs`.

- [ ] **Step 2: Run tests to verify they fail**
  Run: `pnpm test tests/ai-client.test.ts tests/rate-limit.test.ts`
  Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/lib/prompt.ts`, `src/lib/ai-client.ts`, and `src/lib/rate-limit.ts`**
  - `src/lib/prompt.ts`: `canAllowClarify(req)` returns `!req.skipClarify && req.history.length === 0 && req.clarificationAnswers.length === 0`. `buildSystemPrompt` outputs a structured hardware-senior-engineer prompt pinning all JSON keys from Spec §5.2, safety-first alerts, strict tool matching (only tools in `req.tools` or `"目视/无需工具"`), anti-pinout-hallucination rule, and either allowing or forbidding `mode: "clarify"`.
  - `src/lib/ai-client.ts`: `loadAiConfig` reads `AI_API_KEY`, `AI_BASE_URL` (default `https://api.deepseek.com`), `AI_MODEL` (default `deepseek-flash`). `diagnoseWithAi` uses `new OpenAI({ apiKey, baseURL, timeout })` unless `deps.createCompletion` is injected for testing; parses via `stripJsonFences` + `JSON.parse` + `AiResultSchema.safeParse`; checks `!canAllowClarify(req) && parsed.mode === "clarify"`; runs at most 1 repair turn appending the parse/rule violation error; classifies OpenAI SDK status errors and timeouts into `AiServiceError` with clear Chinese messages mentioning `.env.local` or 离线演示模式.
  - `src/lib/rate-limit.ts`: sliding-window timestamp array per key with basic map pruning to avoid unbounded memory growth.

- [ ] **Step 4: Run tests & typecheck to verify pass**
  Run: `pnpm test tests/ai-client.test.ts tests/rate-limit.test.ts && pnpm typecheck`
  Expected: All tests PASS, 0 TypeScript errors.

- [ ] **Step 5: Commit**
  ```bash
  git add src/lib/prompt.ts src/lib/ai-client.ts src/lib/rate-limit.ts tests/ai-client.test.ts tests/rate-limit.test.ts
  git commit -m "feat: add hardware prompt builder, pluggable AI client with JSON repair, and IP rate limiter"
  ```

---

### Task 3: `POST /api/diagnose` Route Handler & Integration Tests

**Files:**
- Create: `src/app/api/diagnose/route.ts`
- Test: `tests/diagnose-route.test.ts`

**Interfaces:**
- Consumes: `DiagnoseRequestSchema`, `MAX_BODY_BYTES` (`src/lib/schemas.ts`); `getDemoResponse` (`src/lib/presets.ts`); `diagnoseWithAi`, `AiServiceError` (`src/lib/ai-client.ts`); `createRateLimiter` (`src/lib/rate-limit.ts`).
- Produces: `export async function POST(request: Request): Promise<NextResponse>` and `export function createDiagnoseHandler(deps?)` (testable factory wired to `POST`).

- [ ] **Step 1: Write failing tests in `tests/diagnose-route.test.ts`**
  Test cases:
  - Returns `413` with Chinese message when payload exceeds `4MB` (checked via both `Content-Length` header and actual body byte length).
  - Returns `400` with Chinese message on invalid JSON or Zod validation failure (e.g., empty description + no images, or 3 images).
  - Returns `200` with `{ ...result, isDemo: true }` in `demoMode: true` without invoking live AI client or consuming rate-limit quota? (Note: still apply rate limit or keep generous; actually rate-limiting live AI calls while allowing Demo Mode freely is best UX — pin: Demo Mode bypasses live AI rate limit so HR can click demos freely!).
  - Returns `429` with `Retry-After` header and Chinese message when live AI requests exceed configured limit for the same IP.
  - Delegates valid live requests (including follow-up turns with `history` + `checkedSteps`) to `diagnoseWithAi` and returns `200` with `{ ...result, isDemo: false }`.
  - Translates `AiServiceError` (e.g. `401`, `503`) to matching HTTP status with `{ error: err.userMessage, code: err.code }`.

- [ ] **Step 2: Run test to verify it fails**
  Run: `pnpm test tests/diagnose-route.test.ts`
  Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/app/api/diagnose/route.ts`**
  Export `createDiagnoseHandler(deps)` and default `POST = createDiagnoseHandler()`. Read raw text with byte-length guard (`Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES` -> `413`), parse JSON, validate with `DiagnoseRequestSchema`, handle `demoMode` via `getDemoResponse`, enforce IP rate limit (reading `x-forwarded-for` first hop or fallback `"local"`, limit from `RATE_LIMIT_MAX_PER_HOUR` default `20`), call `diagnoseWithAi`, and return clean JSON responses.

- [ ] **Step 4: Run tests & typecheck to verify pass**
  Run: `pnpm test tests/diagnose-route.test.ts && pnpm typecheck`
  Expected: All tests PASS, 0 TypeScript errors.

- [ ] **Step 5: Commit**
  ```bash
  git add src/app/api/diagnose/route.ts tests/diagnose-route.test.ts
  git commit -m "feat: implement POST /api/diagnose with payload guard, rate limiting, and demo mode"
  ```

---

### Task 4: Browser Utilities — Local Logbook (`localStorage`) & Image Compression

**Files:**
- Create: `src/lib/logbook.ts`
- Create: `src/lib/image-compress.ts`
- Test: `tests/logbook.test.ts`

**Interfaces:**
- Consumes: `LogbookEntry`, `LogbookEntrySchema`, `DiagnoseResponse` (`src/lib/schemas.ts`); `DEFAULT_TOOLS` (`src/lib/presets.ts`).
- Produces (`src/lib/logbook.ts`):
  - `LOGBOOK_STORAGE_KEY = "debugmate_logbook_v1"`
  - `TOOLS_STORAGE_KEY = "debugmate_tools_v1"`
  - `loadLogbook(storage?: Pick<Storage, "getItem">): LogbookEntry[]`
  - `saveLogbookEntry(entry: Omit<LogbookEntry, "id" | "createdAt">, storage?: Storage): LogbookEntry[]`
  - `updateLogbookNote(id: string, resolutionNote: string, title?: string, storage?: Storage): LogbookEntry[]`
  - `deleteLogbookEntry(id: string, storage?: Storage): LogbookEntry[]`
  - `filterLogbookEntries(entries: LogbookEntry[], keyword: string): LogbookEntry[]`
  - `exportEntryToMarkdown(entry: LogbookEntry): string`
  - `loadSavedTools(storage?: Pick<Storage, "getItem">): string[]`
  - `saveTools(tools: string[], storage?: Pick<Storage, "setItem">): void`
- Produces (`src/lib/image-compress.ts`):
  - `ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const`
  - `computeScaledDimensions(width: number, height: number, maxEdge?: number): { width: number; height: number }`
  - `validateImageFile(file: { type: string; size: number }): { ok: true } | { ok: false; error: string }`
  - `compressImageFile(file: File, maxEdge?: number, quality?: number): Promise<string>`

- [ ] **Step 1: Write failing tests in `tests/logbook.test.ts`**
  Test cases:
  - `saveLogbookEntry` prepends newest entry under `debugmate_logbook_v1`, persists only schema-valid fields (no raw `data:image` base64 stored even if extra property passed), and `loadLogbook` reads it back.
  - `loadLogbook` returns `[]` safely when storage contains corrupted JSON (`"{bad json"`) or non-array data, and `loadSavedTools` falls back to `DEFAULT_TOOLS` when empty/corrupted.
  - `updateLogbookNote`, `deleteLogbookEntry`, and `filterLogbookEntries` (case-insensitive match across title, faultInput, resolutionNote, summary).
  - `exportEntryToMarkdown` outputs clean Markdown containing title, date, safety alerts, probable causes, checklist steps, and resolution note.
  - `validateImageFile` rejects non-image MIME (e.g., `application/pdf`) with Chinese error; `computeScaledDimensions(4000, 2000, 1280)` returns `{ width: 1280, height: 640 }` and leaves smaller images `(800, 600)` unscaled.

- [ ] **Step 2: Run test to verify it fails**
  Run: `pnpm test tests/logbook.test.ts`
  Expected: FAIL with module not found.

- [ ] **Step 3: Implement `src/lib/logbook.ts` and `src/lib/image-compress.ts`**
  - `src/lib/logbook.ts`: wrap all `localStorage` access in `try/catch` (handles SSR, private browsing, quota errors), validate loaded items via `LogbookEntrySchema.safeParse` (skipping invalid legacy items instead of crashing), generate clean IDs (`crypto.randomUUID()` with timestamp fallback).
  - `src/lib/image-compress.ts`: pure `computeScaledDimensions` and `validateImageFile`, plus browser `compressImageFile` using `createImageBitmap`/`Image` + HTML `<canvas>` `toDataURL("image/jpeg", 0.8)`.

- [ ] **Step 4: Run tests & typecheck to verify pass**
  Run: `pnpm test tests/logbook.test.ts && pnpm typecheck`
  Expected: All tests PASS, 0 TypeScript errors.

- [ ] **Step 5: Commit**
  ```bash
  git add src/lib/logbook.ts src/lib/image-compress.ts tests/logbook.test.ts
  git commit -m "feat: add resilient localStorage logbook, Markdown export, and client image compression"
  ```

---

### Task 5: Frontend Workbench UI (Full Interactive Flow)

**Files:**
- Create: `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx`
- Create: `src/components/Header.tsx`
- Create: `src/components/FaultInputPanel.tsx`
- Create: `src/components/ClarifyCard.tsx`
- Create: `src/components/DiagnosisCard.tsx`
- Create: `src/components/SaveLogModal.tsx`
- Create: `src/components/LogbookDrawer.tsx`

**Interfaces:**
- Consumes: All types/helpers from `src/lib/schemas.ts`, `presets.ts`, `logbook.ts`, `image-compress.ts`, and `POST /api/diagnose`.
- Produces: Complete responsive single-page workbench matching Spec §5.1.

- [ ] **Step 1: Create `src/app/layout.tsx` and `src/app/globals.css`**
  Configure Chinese `<html lang="zh-CN">`, metadata title `"硬件调试 AI 助手 · DebugMate"`, Tailwind v4 import, and crisp hardware-lab visual theme (clean slate/zinc surface, high-contrast amber/red safety alerts, emerald checked states, responsive desktop two-column / mobile stacked layout).

- [ ] **Step 2: Implement `Header.tsx` and `FaultInputPanel.tsx`**
  - `Header.tsx`: brand title, Online AI / 离线演示模式 toggle pill (clearly shows current mode badge), `[📚 我的经验本 (count)]` button.
  - `FaultInputPanel.tsx`:
    1. Primary unconstrained free-text `<textarea>` (with clear placeholder & Ctrl+V image paste support).
    2. Optional drag/click image upload (max 2 images, shows compressed previews + remove `×` button + Chinese error toast on invalid type/limit, plus gentle privacy reminder "勿上传涉及公司保密协议的图纸").
    3. Optional clickable `QUICK_TAGS` chips (never required, toggle highlight).
    4. Persistent `AVAILABLE_TOOLS` checkboxes (synced to `localStorage` via `loadSavedTools`/`saveTools`).
    5. 3 one-click `DEMO_CASES` buttons filling description & tags immediately.
    6. Submit button `[🚀 开始智能诊断]` (disabled while loading or when both text and images are empty).

- [ ] **Step 3: Implement `ClarifyCard.tsx`, `DiagnosisCard.tsx`, `SaveLogModal.tsx`, and `LogbookDrawer.tsx`**
  - `ClarifyCard.tsx`: displays `briefUnderstanding`, renders 1–3 questions with clickable option pills + `"其他（自己填）"` text input per question, `[提交补充，生成排查清单]` button, and `[跳过追问，直接给排查建议]` button.
  - `DiagnosisCard.tsx`:
    - Displays round badge (e.g., `第 1 轮诊断` / `第 2 轮跟进`, with Demo badge if `isDemo`), prominent ⚡`safetyAlerts` banner, 🔍`probableCauses` cards with color-coded `高/中/低` badges, and ✅`steps` interactive checklist with live progress bar (`已完成 X/Y 步`), `toolNeeded` pill, `expectedNormal`, and `ifAbnormal`.
    - Renders collapsible previous rounds when user has done follow-up turns.
    - Renders `💬 汇报测量结果，继续下一步` follow-up form (guided by `nextPromptHint`, free text + optional follow-up photo upload, sends `history` + `checkedSteps` to `POST /api/diagnose`).
    - Renders `[💾 存进我的经验本]` button.
  - `SaveLogModal.tsx`: pre-fills title from `diagnosis.summary`, optional textarea for `"实际查明原因 / 解决备注"`, confirms save to `localStorage`.
  - `LogbookDrawer.tsx`: slide-over panel with keyword search input, list of saved cases, expand/inspect full diagnosis card, inline edit resolution note, delete confirmation, and `[📋 复制 Markdown 总结]` button with "已复制" feedback.

- [ ] **Step 4: Wire complete state flow in `src/app/page.tsx`**
  Coordinate input state, tool persistence, clarify -> diagnose -> multi-round follow-up history, friendly error banner (with 1-click "切换到离线演示模式体验" button when API key is missing/errored), save modal, and logbook drawer.

- [ ] **Step 5: Verify build, types, all tests, and live browser walkthrough**
  Run: `pnpm test && pnpm typecheck && pnpm build`
  Expected: All unit/route tests PASS, 0 TS errors, production `next build` succeeds with standalone output.
  Then start `pnpm dev` and verify in a real browser (using browser subagent or manual check with screenshot inspection):
  - One-click Demo Case -> structured diagnosis card renders cleanly with safety alert, causes, and checkable steps.
  - Vague input ("板子坏了") in Demo Mode -> clarify card appears with options + custom input -> submit/skip yields diagnosis.
  - Checking steps + submitting follow-up measurement -> round 2 updates cleanly.
  - Saving to Logbook -> drawer shows item, search filters it, Markdown copy works, reload preserves both tools and logbook.
  - Zero console errors or hydration warnings.

- [ ] **Step 6: Commit**
  ```bash
  git add src/app/ src/components/
  git commit -m "feat: build DebugMate workbench UI, clarify/diagnosis cards, follow-up flow, and logbook drawer"
  ```

---

### Task 6: Deployment Packaging (`Dockerfile`), Portfolio `README.md` & `LEARNING_LOG.md`

**Files:**
- Create: `Dockerfile`
- Create: `.dockerignore`
- Create: `README.md`
- Create: `LEARNING_LOG.md`

**Interfaces:**
- Consumes: `next.config.ts` (`output: "standalone"`), `.env.example`, completed application structure.
- Produces: Containerized deployment config (listening on `PORT` default `7860` or `3000` — ModelScope Studio uses `7860`, configurable via `ENV PORT=7860` with `HOSTNAME=0.0.0.0`), GitHub portfolio README, and 0-foundation learning archive.

- [ ] **Step 1: Create `Dockerfile` and `.dockerignore`**
  Multi-stage Node 24 Alpine Dockerfile using `pnpm` (`corepack enable`), building Next.js standalone output (`node server.js`), exposing `7860` (ModelScope Studio standard port, overridable via `PORT`), strictly excluding `.env.local`, `.git`, `node_modules`, `.next` in `.dockerignore`.

- [ ] **Step 2: Write `README.md` (Portfolio & Interviewer Showcase)**
  Include: project elevator pitch, core features & why they aren't a ChatGPT wrapper (structured JSON output, multimodal vision, tool-aware prompting, anti-loop clarification, local logbook), ASCII/Mermaid architecture diagram, quick start (`pnpm install`, copy `.env.example` -> `.env.local`, `pnpm dev`), how to switch AI models (DeepSeek / Zhipu GLM-4V-Flash / Alibaba Bailian), and Vercel + ModelScope Studio deployment guide.

- [ ] **Step 3: Write `LEARNING_LOG.md` (小y 专属 0 基础成长词典与面试复盘)**
  Include: plain-language dictionary of every term encountered in Project #1 (Git/GitHub、MVP、前端/后端、API Key、`.env.local`、Token、多模态、结构化输出/JSON Schema、Zod 校验、限流、LocalStorage、Docker/部署), "我做了哪些关键产品与技术决策" (including her real "反过度表单化" UX insight!), and ready-to-use **简历项目描述模板 + 高频面试问答** tailored for AI 应用开发 & AI 产品经理 roles.

- [ ] **Step 4: Commit deployment & documentation files**
  ```bash
  git add Dockerfile .dockerignore README.md LEARNING_LOG.md
  git commit -m "docs: add Dockerfile for ModelScope/Vercel deployment, portfolio README, and beginner learning log"
  ```

- [ ] **Step 5: Final full verification & GitHub push**
  Run: `pnpm test && pnpm typecheck && pnpm build && git status && git ls-files .env.local`
  Expected: All tests PASS, 0 TS errors, clean production build, working tree clean, and `git ls-files .env.local` returns empty (proving API key file is NOT tracked).
  Guide 小y to verify her local `.env.local` with her real DeepSeek Key (optional live smoke test) and push commits to GitHub (`git push -u origin main`).
