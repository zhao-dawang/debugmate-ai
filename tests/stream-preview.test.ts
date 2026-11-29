import { describe, expect, it } from "vitest";
import { extractPartialDiagnosisPreview } from "@/lib/stream-preview";

describe("extractPartialDiagnosisPreview", () => {
  it("extracts partial summary and first safety alert from incomplete streaming JSON", () => {
    const partial =
      '{"mode":"diagnose","summary":"5V 上电电源灯不亮且芯片发烫","safetyAlerts":["请立即断开 5V 供电，严禁继续通电！"],"probableCauses":[{"title":"后级短路';
    const preview = extractPartialDiagnosisPreview(partial);
    expect(preview.summary).toBe("5V 上电电源灯不亮且芯片发烫");
    expect(preview.safetyAlert).toBe("请立即断开 5V 供电，严禁继续通电！");
  });

  it("handles escaped quotes and returns empty fields when keys have not streamed yet", () => {
    expect(extractPartialDiagnosisPreview('{"mode":"diag')).toEqual({
      summary: undefined,
      safetyAlert: undefined,
    });

    const escaped =
      '{"mode":"diagnose","summary":"串口 \\"TX/RX\\" 接反排查","safetyAlerts":["核对 3.3V 电平"]}';
    const preview = extractPartialDiagnosisPreview(escaped);
    expect(preview.summary).toBe('串口 "TX/RX" 接反排查');
    expect(preview.safetyAlert).toBe("核对 3.3V 电平");
  });
});
