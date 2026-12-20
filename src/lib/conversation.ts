import type {
  ClarificationAnswer,
  ClarifyQuestion,
  DiagnoseResponse,
  HistoryTurn,
  StepObservation,
} from "./schemas";
import { describeStepObservations } from "./diagnosis-progress";

const MAX_HISTORY_TURNS = 12;
const MAX_HISTORY_SUMMARY_CHARS = 1000;
const MAX_CLARIFY_QUESTION_CHARS = 300;
const MAX_CLARIFY_ANSWER_CHARS = 500;

export interface RoundHistorySource {
  userFeedback?: string;
  diagnosis: DiagnoseResponse;
  observations?: StepObservation[];
}

function clampText(text: string, maxLen: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLen) return trimmed;
  return `${trimmed.slice(0, Math.max(1, maxLen - 1))}…`;
}

/**
 * 为第 1 轮诊断生成完整的初始上下文快照（包含原始故障描述 + 反问补充回答 + 附图标记），
 * 确保后续第 2~N 轮测量跟进时 AI 不会丢失板卡型号、供电电压等原始条件。
 */
export function buildRoundOneContext(
  description: string,
  clarificationAnswers: ClarificationAnswer[],
  hadImages: boolean,
): string {
  const parts: string[] = [];
  const cleanDesc = description.trim();
  if (cleanDesc.length > 0) {
    parts.push(`初始故障：${cleanDesc}`);
  } else if (hadImages) {
    parts.push("初始故障：（用户仅上传了现场图片）");
  }

  if (clarificationAnswers.length > 0) {
    const qa = clarificationAnswers
      .map((item) => `${item.question} -> ${item.answer}`)
      .join("；");
    parts.push(`补充确认：${qa}`);
  }

  if (hadImages && cleanDesc.length > 0) {
    parts.push("（首轮附带了现场照片）");
  }

  return clampText(parts.join(" | ") || "硬件故障排查", MAX_HISTORY_SUMMARY_CHARS);
}

function summarizeAssistantRound(diagnosis: DiagnoseResponse): string {
  const topCauses = diagnosis.probableCauses
    .slice(0, 2)
    .map((c) => `${c.title}(${c.likelihood})`)
    .join("、");
  const stepTitles = diagnosis.steps
    .slice(0, 4)
    .map((s) => s.title)
    .join("；");
  const combined = `${diagnosis.summary}｜可能原因：${topCauses}｜建议步骤：${stepTitles}`;
  return clampText(combined, MAX_HISTORY_SUMMARY_CHARS);
}

/**
 * 组装发送给 /api/diagnose 的历史轮次数组：
 * 1) 始终保留第 1 轮原始故障上下文，避免长对话丢背景；
 * 2) 仅将历史轮次（rounds.slice(0, -1)）的检查记录写入 history，最新一轮的检查记录只由 checkedSteps 传递，
 *    避免在同一次请求 prompt 中重复发送两次并浪费 MAX_HISTORY_TURNS 配额；
 * 3) 严格截断至 <= 12 条且每条 <= 1000 字，防止触发服务端 Zod 400 校验错误。
 */
export function buildFollowUpHistory(rounds: RoundHistorySource[]): HistoryTurn[] {
  const allTurns: HistoryTurn[] = [];
  for (const [index, round] of rounds.entries()) {
    if (round.userFeedback && round.userFeedback.trim().length > 0) {
      allTurns.push({
        role: "user",
        summary: clampText(round.userFeedback, MAX_HISTORY_SUMMARY_CHARS),
      });
    }
    allTurns.push({
      role: "assistant",
      summary: summarizeAssistantRound(round.diagnosis),
    });
    if (index < rounds.length - 1) {
      const observed = describeStepObservations(round.diagnosis.steps, round.observations ?? []);
      if (observed.length > 0) {
        allTurns.push({
          role: "user",
          summary: clampText(`检查结果（仅用户标记，未包含读数）：${observed.join("；")}`, MAX_HISTORY_SUMMARY_CHARS),
        });
      }
    }
  }

  if (allTurns.length <= MAX_HISTORY_TURNS) {
    return allTurns;
  }

  // 保留第 1 条初始故障描述 + 最新 11 条进展，确保总长度不超过 12
  return [allTurns[0], ...allTurns.slice(-(MAX_HISTORY_TURNS - 1))];
}

/**
 * 安全构建反问回答数组：按服务端 Zod 限制截断问题(<=300)与回答(<=500)，
 * 避免模型生成过长问题或用户粘贴长文本时引发 400 校验失败。
 */
export function buildClarificationAnswers(
  questions: ClarifyQuestion[],
  answerById: Record<string, string>,
): ClarificationAnswer[] {
  return questions.slice(0, 5).map((q) => ({
    question: clampText(q.question, MAX_CLARIFY_QUESTION_CHARS),
    answer: clampText(answerById[q.id] || "暂不确定", MAX_CLARIFY_ANSWER_CHARS),
  }));
}
