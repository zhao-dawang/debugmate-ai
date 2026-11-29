import { describe, expect, it } from "vitest";
import {
  HARDWARE_GUIDES,
  KNOWLEDGE_CATEGORIES,
  filterHardwareGuides,
} from "@/lib/knowledge";

describe("hardware debugging knowledge base", () => {
  it("provides at least 8 curated guides across defined categories", () => {
    expect(KNOWLEDGE_CATEGORIES.length).toBeGreaterThanOrEqual(4);
    expect(HARDWARE_GUIDES.length).toBeGreaterThanOrEqual(8);
    for (const guide of HARDWARE_GUIDES) {
      expect(guide.title.length).toBeGreaterThan(0);
      expect(guide.safetyFirst.length).toBeGreaterThan(0);
      expect(guide.quickChecks.length).toBeGreaterThanOrEqual(3);
      expect(guide.promptTemplate.length).toBeGreaterThan(10);
    }
  });

  it("filters guides by category and case-insensitive keyword", () => {
    const powerGuides = filterHardwareGuides(HARDWARE_GUIDES, "电源供电", "");
    expect(powerGuides.length).toBeGreaterThanOrEqual(2);
    expect(powerGuides.every((g) => g.category === "电源供电")).toBe(true);

    const uartMatches = filterHardwareGuides(HARDWARE_GUIDES, "全部", "uart");
    expect(uartMatches.length).toBeGreaterThanOrEqual(1);
    expect(uartMatches[0].title).toContain("串口");

    expect(filterHardwareGuides(HARDWARE_GUIDES, "全部", "不存在的冷门词")).toEqual([]);
  });
});
