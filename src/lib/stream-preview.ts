export interface PartialDiagnosisPreview {
  summary?: string;
  safetyAlert?: string;
}

function unescapeJsonString(raw: string): string {
  try {
    return JSON.parse(`"${raw}"`) as string;
  } catch {
    return raw.replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }
}

/**
 * 在完整 JSON 尚未流式传输完毕前，提前解析已生成的 summary 和首条 safetyAlerts，
 * 让用户在 ~1 秒内即可看到故障摘要与关键电气安全警告。
 */
export function extractPartialDiagnosisPreview(
  rawJsonChunk: string,
): PartialDiagnosisPreview {
  const summaryMatch = rawJsonChunk.match(
    /"summary"\s*:\s*"((?:[^"\\]|\\.)*)"/,
  );
  const safetyMatch = rawJsonChunk.match(
    /"safetyAlerts"\s*:\s*\[\s*"((?:[^"\\]|\\.)*)"/,
  );

  const summary = summaryMatch?.[1]
    ? unescapeJsonString(summaryMatch[1]).trim()
    : undefined;
  const safetyAlert = safetyMatch?.[1]
    ? unescapeJsonString(safetyMatch[1]).trim()
    : undefined;

  return {
    summary: summary || undefined,
    safetyAlert: safetyAlert || undefined,
  };
}
