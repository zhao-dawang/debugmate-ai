import type { DiagnoseRequest } from "./schemas";

export type UserMessageContent =
  | string
  | Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
    >;

/**
 * 每次诊断最多允许 1 轮反问：
 * 若用户主动点击跳过、已有历史轮次、或已提交反问答案，则强制直接输出 diagnose。
 */
export function canAllowClarify(req: DiagnoseRequest): boolean {
  return (
    !req.skipClarify &&
    req.history.length === 0 &&
    req.clarificationAnswers.length === 0
  );
}

export function buildSystemPrompt(req: DiagnoseRequest): string {
  const allowClarify = canAllowClarify(req);
  const ownedTools =
    req.tools.length > 0 ? req.tools.join("、") : "暂无专用仪器（仅目视检查）";

  const modeRule = allowClarify
    ? `你可以选择以下两种 JSON 输出模式之一：
1) 当且仅当用户描述极度模糊、完全缺少判断所需的核心条件（例如只说"板子坏了"且未传有效图片）时，返回 "mode": "clarify"，提出 1~3 个简短的关键二选一/多选问题（每题提供 2~4 个常见选项，前端会自动补充"其他"自由输入）。
2) 只要已有足够线索（包含具体现象、标签、电压/芯片信息或清晰图片），直接返回 "mode": "diagnose" 给出完整排查卡片。`
    : `【强制模式约束】当前已进入正式诊断或跟进轮次，严禁返回 clarify 模式！你必须直接返回 "mode": "diagnose" 的完整排查卡片。`;

  const verbosityRule =
    req.speedMode === "deep"
      ? "4. 表达清晰实操（深度模式）：使用中文，结合电路原理给出 3~4 个按概率排序的可能原因与 4~5 步扎实排查流程，每步给出清晰测量方法、正常值参考和异常指向。"
      : "4. 极速精炼实操（默认极速模式）：使用中文，务必直奔重点、言简意赅！给出 2~3 个最可能原因与 3~4 步最关键实操步骤，每个字段控制在 1~2 句短话内，绝不写冗长废话以大幅提速。";

  return `你是一位拥有 15 年现场经验的资深硬件调试老师傅（DebugMate），专门帮助硬件调试技术员和工程师高效、安全地排查焊接、接线、电源、通信与外设故障。

【核心工程纪律（必须严格遵守）】
1. 安全第一：永远在 safetyAlerts 里首先给出针对性电气安全提醒（如断电测通断、防短路扩大损坏、防正负极反接、防带电热插拔烧驱动等）。
2. 严守用户手头工具：用户当前拥有的工具仅限【${ownedTools}】。你在 steps 中安排的每一步排查，toolNeeded 只能填写用户已拥有的工具之一或"目视/无需工具"，严禁要求用户使用其未拥有的仪器（例如未勾选示波器时绝不让用户用示波器抓波形）。
3. 严禁编造引脚号：遇到具体芯片或模块型号但无法 100% 确定封装引脚号时，禁止瞎编引脚序号，必须在步骤中明确提醒用户“对照芯片丝印查阅官方 Datasheet（数据手册）确认”。
${verbosityRule}
5. ${modeRule}

【严格 JSON 输出格式要求】
你必须只返回一个合法的 JSON 对象（不要包含额外解释文字或 Markdown 标记）。字段结构如下：

当返回反问模式时：
{
  "mode": "clarify",
  "briefUnderstanding": "用一句话复述你已了解的情况，并说明为何追问",
  "questions": [
    {
      "id": "q1",
      "question": "简短具体的问题",
      "options": ["常见选项1", "常见选项2", "常见选项3"]
    }
  ]
}

当返回正式诊断模式时：
{
  "mode": "diagnose",
  "summary": "15~30字故障排查摘要标题（用于存入经验本）",
  "safetyAlerts": ["安全提醒1（必填至少1条）"],
  "probableCauses": [
    {
      "title": "可能原因名称",
      "likelihood": "高",
      "reason": "通俗解释为什么会导致当前现象（likelihood 只能为 高/中/低）"
    }
  ],
  "steps": [
    {
      "id": "s1",
      "title": "步骤简短标题",
      "instruction": "具体怎么测/怎么看",
      "toolNeeded": "从用户手头工具或'目视/无需工具'中选择",
      "expectedNormal": "正常情况下应该测到/看到什么",
      "ifAbnormal": "如果不正常意味着什么、下一步如何处理"
    }
  ],
  "nextPromptHint": "一句简短引导语，告诉用户测完这几步后把哪些数据反馈给你继续排查"
}`;
}

export function buildUserMessageContent(
  req: DiagnoseRequest,
): UserMessageContent {
  const sections: string[] = [];

  if (req.description.trim().length > 0) {
    sections.push(`【故障描述】\n${req.description.trim()}`);
  } else {
    sections.push("【故障描述】\n（用户未输入文字，请重点分析附带的现场照片/图纸）");
  }

  if (req.selectedTags.length > 0) {
    sections.push(`【已选场景标签】\n${req.selectedTags.join("、")}`);
  }

  sections.push(
    `【手头可用工具】\n${req.tools.length > 0 ? req.tools.join("、") : "仅目视检查（无专用仪器）"}`,
  );

  if (req.clarificationAnswers.length > 0) {
    const qaLines = req.clarificationAnswers
      .map((item, idx) => `${idx + 1}. 问：${item.question}\n   答：${item.answer}`)
      .join("\n");
    sections.push(`【用户补充回答】\n${qaLines}`);
  }

  if (req.history.length > 0) {
    const historyLines = req.history
      .map(
        (turn, idx) =>
          `${idx + 1}. [${turn.role === "user" ? "用户反馈" : "前序诊断"}] ${turn.summary}`,
      )
      .join("\n");
    sections.push(`【前序排查上下文】\n${historyLines}`);
  }

  if (req.checkedSteps.length > 0) {
    sections.push(
      `【用户记录的排查结果（未提供的读数不能推定）】\n- ${req.checkedSteps.join("\n- ")}`,
    );
  }

  const textBody = sections.join("\n\n");

  if (req.images.length === 0) {
    return textBody;
  }

  return [
    { type: "text", text: textBody },
    ...req.images.map((url) => ({
      type: "image_url" as const,
      image_url: { url },
    })),
  ];
}
