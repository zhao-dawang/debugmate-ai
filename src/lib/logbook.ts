import { DEFAULT_TOOLS } from "./presets";
import { describeStepObservations } from "./diagnosis-progress";
import {
  LogbookEntrySchema,
  type DiagnoseResponse,
  type LogbookEntry,
  type StepObservation,
} from "./schemas";

export const LOGBOOK_STORAGE_KEY = "debugmate_logbook_v1";
export const TOOLS_STORAGE_KEY = "debugmate_tools_v1";
const MAX_LOGBOOK_TITLE_CHARS = 200;
const MAX_LOGBOOK_NOTE_CHARS = 2000;

function truncateField(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function getBrowserStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function generateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `case-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readLogbook(storage: Pick<Storage, "getItem">): LogbookEntry[] {
  const raw = storage.getItem(LOGBOOK_STORAGE_KEY);
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const valid: LogbookEntry[] = [];
  for (const item of parsed) {
    const checked = LogbookEntrySchema.safeParse(item);
    if (checked.success) {
      valid.push(checked.data);
    }
  }
  return valid;
}

function mutateLogbook(
  update: (entries: LogbookEntry[]) => LogbookEntry[],
  storage?: Pick<Storage, "getItem" | "setItem"> | null,
): LogbookEntry[] {
  const target = storage ?? getBrowserStorage();
  if (!target) throw new Error("Logbook storage is unavailable");
  const next = update(readLogbook(target));
  target.setItem(LOGBOOK_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function loadLogbook(storage?: Pick<Storage, "getItem"> | null): LogbookEntry[] {
  const target = storage ?? getBrowserStorage();
  if (!target) return [];
  try {
    return readLogbook(target);
  } catch {
    return [];
  }
}

export function saveLogbookEntry(
  entry: Omit<LogbookEntry, "id" | "createdAt">,
  storage?: Pick<Storage, "getItem" | "setItem"> | null,
): LogbookEntry[] {
  const safeTitle =
    truncateField(entry.title, MAX_LOGBOOK_TITLE_CHARS) ||
    truncateField(entry.diagnosis.summary, MAX_LOGBOOK_TITLE_CHARS) ||
    "未命名调试记录";
  const safeNote = truncateField(entry.resolutionNote ?? "", MAX_LOGBOOK_NOTE_CHARS);

  const candidate = {
    id: generateId(),
    createdAt: new Date().toISOString(),
    title: safeTitle,
    faultInput: {
      description: entry.faultInput.description,
      selectedTags: entry.faultInput.selectedTags,
    },
    diagnosis: entry.diagnosis,
    observations: entry.observations,
    resolutionNote: safeNote,
    hadImages: Boolean(entry.hadImages),
  };

  // 通过 LogbookEntrySchema 严格过滤字段，确保绝不把原图 Base64 写入 localStorage
  const validated = LogbookEntrySchema.parse(candidate);
  return mutateLogbook((entries) => [validated, ...entries], storage);
}

export function updateLogbookNote(
  id: string,
  resolutionNote: string,
  title?: string,
  storage?: Pick<Storage, "getItem" | "setItem"> | null,
): LogbookEntry[] {
  return mutateLogbook(
    (entries) =>
      entries.map((item) => {
        if (item.id !== id) return item;
        const nextTitle =
          title !== undefined && truncateField(title, MAX_LOGBOOK_TITLE_CHARS)
            ? truncateField(title, MAX_LOGBOOK_TITLE_CHARS)
            : truncateField(item.title, MAX_LOGBOOK_TITLE_CHARS);
        const candidate = {
          ...item,
          title: nextTitle,
          resolutionNote: truncateField(resolutionNote, MAX_LOGBOOK_NOTE_CHARS),
        };
        const checked = LogbookEntrySchema.safeParse(candidate);
        return checked.success ? checked.data : item;
      }),
    storage,
  );
}

export function deleteLogbookEntry(
  id: string,
  storage?: Pick<Storage, "getItem" | "setItem"> | null,
): LogbookEntry[] {
  return mutateLogbook((entries) => entries.filter((item) => item.id !== id), storage);
}

export function filterLogbookEntries(
  entries: LogbookEntry[],
  keyword: string,
): LogbookEntry[] {
  const q = keyword.trim().toLowerCase();
  if (!q) return entries;
  return entries.filter((entry) => {
    const haystack = [
      entry.title,
      entry.faultInput.description,
      entry.faultInput.selectedTags.join(" "),
      entry.diagnosis.summary,
      entry.resolutionNote,
      entry.diagnosis.probableCauses.map((c) => c.title).join(" "),
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

function recordedResults(diagnosis: DiagnoseResponse, observations: StepObservation[]): string[] {
  const recorded = describeStepObservations(diagnosis.steps, observations);
  return recorded.length ? ["", "## 已记录的检查结果", ...recorded.map((entry) => `- ${entry}`)] : [];
}

export function exportDiagnosisToMarkdown(
  diagnosis: DiagnoseResponse,
  faultInput?: { description?: string; selectedTags?: string[] },
  observations: StepObservation[] = [],
): string {
  const lines: string[] = [
    `# ${diagnosis.summary}`,
    "",
    faultInput?.selectedTags && faultInput.selectedTags.length > 0
      ? `- **场景标签**：${faultInput.selectedTags.join("、")}`
      : "",
    "",
    "## 故障描述",
    faultInput?.description?.trim() || "（已通过照片或快捷场景提交）",
    "",
    "## ⚡ 安全提醒",
    ...diagnosis.safetyAlerts.map((alert) => `- ${alert}`),
    "",
    "## 🔍 最可能原因",
    ...diagnosis.probableCauses.map(
      (c, i) => `${i + 1}. **${c.title}**（概率：${c.likelihood}）— ${c.reason}`,
    ),
    "",
    "## ✅ 排查清单",
    ...diagnosis.steps.map(
      (s, i) =>
        `${i + 1}. **${s.title}**（工具：${s.toolNeeded}）\n   - 操作：${s.instruction}\n   - 正常参考：${s.expectedNormal}\n   - 异常指向：${s.ifAbnormal}`,
    ),
    ...recordedResults(diagnosis, observations),
  ];

  return lines
    .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
    .join("\n")
    .trim();
}

export function exportEntryToMarkdown(entry: LogbookEntry): string {
  const dateText = entry.createdAt.slice(0, 16).replace("T", " ");
  const lines: string[] = [
    `# ${entry.title}`,
    "",
    `- **记录时间**：${dateText}`,
    entry.faultInput.selectedTags.length > 0
      ? `- **场景标签**：${entry.faultInput.selectedTags.join("、")}`
      : "",
    `- **是否附带现场图片**：${entry.hadImages ? "是（仅用于当时诊断，本地经验本不存原图）" : "否"}`,
    "",
    "## 故障描述",
    entry.faultInput.description.trim() || "（仅上传图片）",
    "",
    "## ⚡ 安全提醒",
    ...entry.diagnosis.safetyAlerts.map((alert) => `- ${alert}`),
    "",
    "## 🔍 最可能原因",
    ...entry.diagnosis.probableCauses.map(
      (c, i) => `${i + 1}. **${c.title}**（概率：${c.likelihood}）— ${c.reason}`,
    ),
    "",
    "## ✅ 排查清单",
    ...entry.diagnosis.steps.map(
      (s, i) =>
        `${i + 1}. **${s.title}**（工具：${s.toolNeeded}）\n   - 操作：${s.instruction}\n   - 正常参考：${s.expectedNormal}\n   - 异常指向：${s.ifAbnormal}`,
    ),
    ...recordedResults(entry.diagnosis, entry.observations ?? []),
    "",
    "## 🛠️ 实际解决备注",
    entry.resolutionNote.trim() || "（暂未填写最终解决备注）",
  ];

  return lines.filter((line, idx, arr) => !(line === "" && arr[idx - 1] === "")).join("\n");
}

export function loadSavedTools(storage?: Pick<Storage, "getItem"> | null): string[] {
  const target = storage ?? getBrowserStorage();
  if (!target) return [...DEFAULT_TOOLS];
  try {
    const raw = target.getItem(TOOLS_STORAGE_KEY);
    if (!raw) return [...DEFAULT_TOOLS];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...DEFAULT_TOOLS];
    const valid = parsed.filter((t): t is string => typeof t === "string" && t.trim().length > 0);
    return valid;
  } catch {
    return [...DEFAULT_TOOLS];
  }
}

export function saveTools(
  tools: string[],
  storage?: Pick<Storage, "setItem"> | null,
): void {
  const target = storage ?? getBrowserStorage();
  if (!target) return;
  try {
    target.setItem(TOOLS_STORAGE_KEY, JSON.stringify(tools));
  } catch {
    // 忽略隐私模式或配额错误
  }
}
