import { describe, expect, it } from "vitest";
import {
  LOGBOOK_STORAGE_KEY,
  TOOLS_STORAGE_KEY,
  deleteLogbookEntry,
  exportDiagnosisToMarkdown,
  exportEntryToMarkdown,
  filterLogbookEntries,
  loadLogbook,
  loadSavedTools,
  saveLogbookEntry,
  saveTools,
  updateLogbookNote,
} from "@/lib/logbook";
import {
  ALLOWED_IMAGE_TYPES,
  computeScaledDimensions,
  validateImageFile,
} from "@/lib/image-compress";
import { DEFAULT_TOOLS } from "@/lib/presets";
import type { DiagnoseResponse } from "@/lib/schemas";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

const SAMPLE_DIAGNOSIS: DiagnoseResponse = {
  mode: "diagnose",
  summary: "5V 上电电源灯不亮且稳压芯片发烫",
  safetyAlerts: ["请立即断电排查短路"],
  probableCauses: [
    { title: "3.3V 对地连锡短路", likelihood: "高", reason: "刚焊完最常见" },
  ],
  steps: [
    {
      id: "s1",
      title: "断电测通断",
      instruction: "蜂鸣档测 3.3V-GND",
      toolNeeded: "万用表",
      expectedNormal: "不长鸣",
      ifAbnormal: "检查电容连锡",
    },
  ],
  nextPromptHint: "测完告诉我阻值",
};

describe("logbook localStorage utilities", () => {
  it("reports failed writes without replacing the stored entries", () => {
    const storage = createMemoryStorage();
    const entry = {
      title: "电源排查",
      faultInput: { description: "板子未上电", selectedTags: [] },
      diagnosis: SAMPLE_DIAGNOSIS,
      resolutionNote: "排查中",
      hadImages: false,
    };
    const saved = saveLogbookEntry(entry, storage);
    const fullStorage = {
      getItem: storage.getItem,
      setItem: () => {
        throw new DOMException("Full", "QuotaExceededError");
      },
    };

    expect(() => saveLogbookEntry(entry, fullStorage)).toThrow();
    expect(() => updateLogbookNote(saved[0].id, "新备注", undefined, fullStorage)).toThrow();
    expect(() => deleteLogbookEntry(saved[0].id, fullStorage)).toThrow();
    expect(loadLogbook(storage)).toEqual(saved);
  });

  it("does not overwrite existing entries if reading the storage fails", () => {
    const storage = createMemoryStorage();
    const entry = {
      title: "电源排查",
      faultInput: { description: "板子未上电", selectedTags: [] },
      diagnosis: SAMPLE_DIAGNOSIS,
      resolutionNote: "",
      hadImages: false,
    };
    const saved = saveLogbookEntry(entry, storage);
    const unreadableStorage = {
      getItem: () => {
        throw new DOMException("Unavailable", "SecurityError");
      },
      setItem: storage.setItem,
    };

    expect(() => saveLogbookEntry(entry, unreadableStorage)).toThrow();
    expect(loadLogbook(storage)).toEqual(saved);
  });

  it("prepends entries under debugmate_logbook_v1 and never persists raw base64 image data", () => {
    const storage = createMemoryStorage();
    const extraImageInput = {
      title: "AMS1117 发烫排查",
      faultInput: { description: "5V上电发烫", selectedTags: ["芯片/板子发烫"] },
      diagnosis: SAMPLE_DIAGNOSIS,
      resolutionNote: "发现 C3 电容连锡，用烙铁清理后正常",
      hadImages: true,
      images: ["data:image/jpeg;base64,HUGE_RAW_IMAGE_DATA"],
    };

    const list1 = saveLogbookEntry(
      extraImageInput as Parameters<typeof saveLogbookEntry>[0],
      storage,
    );
    expect(list1).toHaveLength(1);
    expect(list1[0].title).toBe("AMS1117 发烫排查");
    expect(list1[0].hadImages).toBe(true);

    const rawStored = storage.getItem(LOGBOOK_STORAGE_KEY) ?? "";
    expect(rawStored).not.toContain("data:image/jpeg");
    expect(rawStored).not.toContain("HUGE_RAW_IMAGE_DATA");

    const list2 = saveLogbookEntry(
      {
        title: "串口无输出排查",
        faultInput: { description: "UART 没数据", selectedTags: ["串口/通信不通"] },
        diagnosis: { ...SAMPLE_DIAGNOSIS, summary: "串口无输出" },
        resolutionNote: "",
        hadImages: false,
      },
      storage,
    );
    expect(list2).toHaveLength(2);
    expect(list2[0].title).toBe("串口无输出排查");
    expect(loadLogbook(storage)).toHaveLength(2);
  });

  it("handles corrupted JSON or storage exceptions gracefully without throwing", () => {
    const storage = createMemoryStorage();
    storage.setItem(LOGBOOK_STORAGE_KEY, "{broken json");
    expect(loadLogbook(storage)).toEqual([]);

    storage.setItem(LOGBOOK_STORAGE_KEY, JSON.stringify({ notAnArray: true }));
    expect(loadLogbook(storage)).toEqual([]);

    storage.setItem(TOOLS_STORAGE_KEY, "not-valid-json");
    expect(loadSavedTools(storage)).toEqual([...DEFAULT_TOOLS]);

    const throwingStorage = {
      getItem: () => {
        throw new Error("SecurityError: disabled");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    expect(loadLogbook(throwingStorage)).toEqual([]);
    expect(loadSavedTools(throwingStorage)).toEqual([...DEFAULT_TOOLS]);
    expect(() => saveTools(["万用表"], throwingStorage)).not.toThrow();
  });

  it("supports updating notes, deleting entries, keyword filtering, and Markdown export", () => {
    const storage = createMemoryStorage();
    const afterSave = saveLogbookEntry(
      {
        title: "STM32 串口无数据",
        faultInput: { description: "波特率115200无打印", selectedTags: ["串口/通信不通"] },
        diagnosis: SAMPLE_DIAGNOSIS,
        resolutionNote: "",
        hadImages: false,
      },
      storage,
    );
    const id = afterSave[0].id;

    const updated = updateLogbookNote(id, "TX/RX 接反了，对调后正常", "STM32 串口接反修复", storage);
    expect(updated[0].title).toBe("STM32 串口接反修复");
    expect(updated[0].resolutionNote).toBe("TX/RX 接反了，对调后正常");

    expect(filterLogbookEntries(updated, "stm32")).toHaveLength(1);
    expect(filterLogbookEntries(updated, "对调后正常")).toHaveLength(1);
    expect(filterLogbookEntries(updated, "步进电机")).toHaveLength(0);

    const md = exportEntryToMarkdown(updated[0]);
    expect(md).toContain("# STM32 串口接反修复");
    expect(md).toContain("请立即断电排查短路");
    expect(md).toContain("3.3V 对地连锡短路");
    expect(md).toContain("断电测通断");
    expect(md).toContain("TX/RX 接反了，对调后正常");

    const quickMd = exportDiagnosisToMarkdown(SAMPLE_DIAGNOSIS, {
      description: "5V上电发烫",
      selectedTags: ["芯片/板子发烫"],
    });
    expect(quickMd).toContain("# 5V 上电电源灯不亮且稳压芯片发烫");
    expect(quickMd).toContain("请立即断电排查短路");
    expect(quickMd).toContain("断电测通断");

    const afterDelete = deleteLogbookEntry(id, storage);
    expect(afterDelete).toHaveLength(0);
  });

  it("persists and reloads user tools", () => {
    const storage = createMemoryStorage();
    expect(loadSavedTools(storage)).toEqual([...DEFAULT_TOOLS]);
    saveTools(["万用表", "示波器"], storage);
    expect(loadSavedTools(storage)).toEqual(["万用表", "示波器"]);
  });

  it("safely truncates >200-char titles and >2000-char resolution notes on save and update without crashing or dropping entries on reload", () => {
    const storage = createMemoryStorage();
    const longTitle = "超长故障摘要".repeat(60); // > 200 chars
    const longNote = "详细排查过程".repeat(450); // > 2000 chars

    const saved = saveLogbookEntry(
      {
        title: longTitle,
        faultInput: { description: "测试超长标题", selectedTags: [] },
        diagnosis: { ...SAMPLE_DIAGNOSIS, summary: longTitle },
        resolutionNote: longNote,
        hadImages: false,
      },
      storage,
    );
    expect(saved).toHaveLength(1);
    expect(saved[0].title.length).toBeLessThanOrEqual(200);
    expect(saved[0].resolutionNote.length).toBeLessThanOrEqual(2000);
    expect(loadLogbook(storage)).toHaveLength(1);

    const updated = updateLogbookNote(
      saved[0].id,
      "新备注".repeat(900),
      "新标题".repeat(100),
      storage,
    );
    expect(updated[0].title.length).toBeLessThanOrEqual(200);
    expect(updated[0].resolutionNote.length).toBeLessThanOrEqual(2000);

    // Reloading from localStorage MUST keep the entry instead of silently discarding it
    const reloaded = loadLogbook(storage);
    expect(reloaded).toHaveLength(1);
    expect(reloaded[0].resolutionNote.length).toBe(2000);
  });
});

describe("image-compress pure helpers", () => {
  it("validates allowed image MIME types and rejects PDFs or huge raw files", () => {
    expect(ALLOWED_IMAGE_TYPES).toEqual(["image/jpeg", "image/png", "image/webp"]);
    expect(validateImageFile({ type: "image/jpeg", size: 500_000 })).toEqual({ ok: true });

    const badMime = validateImageFile({ type: "application/pdf", size: 100_000 });
    expect(badMime.ok).toBe(false);
    if (!badMime.ok) {
      expect(badMime.error).toContain("图片");
    }

    const hugeFile = validateImageFile({ type: "image/png", size: 25 * 1024 * 1024 });
    expect(hugeFile.ok).toBe(false);
  });

  it("accepts mobile camera photo variants (image/jpg, HEIC/HEIF, empty MIME with image ext) while rejecting non-images", () => {
    expect(validateImageFile({ type: "image/jpg", size: 2 * 1024 * 1024 })).toEqual({
      ok: true,
    });
    expect(validateImageFile({ type: "IMAGE/JPEG", size: 18 * 1024 * 1024 })).toEqual({
      ok: true,
    });
    expect(validateImageFile({ type: "image/heic", size: 3 * 1024 * 1024 })).toEqual({
      ok: true,
    });
    expect(
      validateImageFile({ type: "", name: "IMG_20261129_142600.jpg", size: 4 * 1024 * 1024 }),
    ).toEqual({ ok: true });

    const emptyNonImage = validateImageFile({
      type: "",
      name: "schematic.pdf",
      size: 500_000,
    });
    expect(emptyNonImage.ok).toBe(false);

    const gifFile = validateImageFile({
      type: "image/gif",
      name: "anim.gif",
      size: 500_000,
    });
    expect(gifFile.ok).toBe(false);
  });

  it("scales large dimensions proportionally to maxEdge and keeps small images unchanged", () => {
    expect(computeScaledDimensions(4000, 2000, 1280)).toEqual({ width: 1280, height: 640 });
    expect(computeScaledDimensions(1500, 3000, 1280)).toEqual({ width: 640, height: 1280 });
    expect(computeScaledDimensions(800, 600, 1280)).toEqual({ width: 800, height: 600 });
  });
});
