import type { AiResult, DiagnoseRequest, TroubleshootStep } from "./schemas";

export const QUICK_TAGS = [
  "刚焊完首次上电",
  "原本正常突然故障",
  "电源灯不亮",
  "芯片/板子发烫",
  "输出电压偏低",
  "串口/通信不通",
  "反复重启",
  "电机/外设异常",
] as const;

export const AVAILABLE_TOOLS = [
  "万用表",
  "电烙铁",
  "可调直流电源",
  "示波器",
  "逻辑分析仪",
  "USB转TTL模块",
] as const;

export const DEFAULT_TOOLS = ["万用表", "电烙铁"] as const;

export interface DemoCase {
  id: string;
  label: string;
  description: string;
  tags: readonly string[];
}

export const DEMO_CASES: readonly DemoCase[] = [
  {
    id: "power-hot",
    label: "案例 1：5V 上电发烫不亮",
    description:
      "刚焊完一块 5V 转 3.3V 的电源与主控板，首次接上 5V 供电后电源灯不亮，几秒钟内稳压芯片（AMS1117-3.3）明显发烫，已马上断电。",
    tags: ["刚焊完首次上电", "电源灯不亮", "芯片/板子发烫"],
  },
  {
    id: "uart-silent",
    label: "案例 2：串口接上收不到数据",
    description:
      "主板供电和指示灯都正常，用 USB 转 TTL 模块接上板子串口，在电脑串口助手里设了 115200 波特率，但完全收不到任何打印数据。",
    tags: ["串口/通信不通"],
  },
  {
    id: "stepper-vibrate",
    label: "案例 3：步进电机只嗡嗡抖动",
    description:
      "接了一颗 42 两相四线步进电机和驱动板，12V 上电发脉冲后，电机轴只在原地嗡嗡抖动不转动，驱动芯片有点温热。",
    tags: ["电机/外设异常"],
  },
] as const;

const VISUAL_FALLBACK_STEP: TroubleshootStep = {
  id: "s-visual",
  title: "断电目视复查接线、极性与焊点",
  instruction:
    "先完全断开电源，沿供电与信号路径逐一核对正负极、接插件插针方向以及关键焊点有无连锡、虚焊或烧焦变色；不确定的芯片引脚请对照官方 Datasheet 核实。",
  toolNeeded: "目视/无需工具",
  expectedNormal: "接线与极性正确、插头牢靠、焊点干净无桥接且板面无烧灼异味。",
  ifAbnormal: "保持断电并记录异常位置，先处理接线或焊接问题确认安全后再通电复查。",
};

export function filterDemoStepsByTools(
  steps: TroubleshootStep[],
  tools: string[],
): { steps: TroubleshootStep[]; omittedTools: string[] } {
  const canRun = ({ toolNeeded }: TroubleshootStep) =>
    toolNeeded === "目视/无需工具" || tools.includes(toolNeeded);
  const filteredSteps = steps.filter(canRun);
  const omittedTools = [
    ...new Set(steps.filter((step) => !canRun(step)).map((step) => step.toolNeeded)),
  ];
  return {
    steps: filteredSteps.length > 0 ? filteredSteps : [VISUAL_FALLBACK_STEP],
    omittedTools,
  };
}

/**
 * 离线演示模式响应生成器：
 * 不消耗真实 API 额度，完整覆盖“信息太少先反问 → 生成结构化排查清单 → 测量追问收窄范围”闭环。
 */
export function getDemoResponse(
  req: DiagnoseRequest,
): AiResult & { isDemo: true } {
  const result = buildDemoResponse(req);
  if (result.mode !== "diagnose") return result;

  const { steps, omittedTools } = filterDemoStepsByTools(result.steps, req.tools);
  if (omittedTools.length === 0 && result.steps.length > 0) return result;

  return {
    ...result,
    steps,
    nextPromptHint:
      omittedTools.length > 0
        ? `先反馈当前清单中能完成的检查。不显示需要${omittedTools.join("、")}的步骤；有这些工具后，在「修改重测」中勾选工具再运行。`
        : result.nextPromptHint,
  };
}

function buildDemoResponse(req: DiagnoseRequest): AiResult & { isDemo: true } {
  const text = `${req.description} ${req.selectedTags.join(" ")}`.trim();
  const isFirstTurn =
    req.history.length === 0 && req.clarificationAnswers.length === 0;

  // 首次输入极简且无标签、无图片且未点击跳过时，触发 1 轮温和反问
  if (
    isFirstTurn &&
    !req.skipClarify &&
    req.images.length === 0 &&
    req.selectedTags.length === 0 &&
    req.description.trim().length < 10
  ) {
    return {
      isDemo: true,
      mode: "clarify",
      briefUnderstanding:
        "收到你的故障反馈！目前信息还比较简略，先确认 2 个关键情况就能帮你精准定位：",
      questions: [
        {
          id: "q1",
          question: "这块板子是刚焊完/刚接完线，还是之前能正常工作突然坏的？",
          options: ["刚焊完首次上电", "之前正常突然坏了", "刚改完接线或外设"],
        },
        {
          id: "q2",
          question: "上电后有没有看到电源灯亮、或者摸到某个器件明显发烫？",
          options: ["灯不亮且不发烫", "灯不亮且有发烫", "灯亮但功能异常"],
        },
      ],
    };
  }

  // 多轮跟进模式（汇报测量结果后收窄范围）
  if (req.history.length > 0) {
    const steps: TroubleshootStep[] = [
      {
        id: "f1",
        title: "按新测得现象隔离可疑支路",
        instruction:
          "先断开外接负载或拔掉可疑插针，只保留最小供电回路后再次测量关键节点电压，确认异常是否由后端外设拉低引起。",
        toolNeeded: "万用表",
        expectedNormal: "断开外设后，电源轨电压恢复至标称值（±5% 以内）且芯片不再发烫。",
        ifAbnormal: "空载依然异常，说明故障锁定在主电源芯片或输入保护电路本身。",
      },
      {
        id: "f2",
        title: "逐点核对芯片引脚与虚焊/连锡",
        instruction:
          "断电后对照芯片丝印查阅官方数据手册核对第 1 脚朝向，重点检查刚动过烙铁的引脚根部有无桥接或冷焊。",
        toolNeeded: "目视/无需工具",
        expectedNormal: "引脚与焊盘对齐、焊点圆润无桥接，丝印方向与板卡第 1 脚标识一致。",
        ifAbnormal: "发现连锡或反焊时，保持断电，记下异常位置。请具备返修工具的人处理，确认无短路后再通电。",
      },
    ];

    return {
      isDemo: true,
      mode: "diagnose",
      summary: `进一步排查：${req.description.trim().slice(0, 28) || "结合测量反馈定位故障"}`,
      safetyAlerts: [
        "【离线演示模式】切换接线或补焊前务必先完全断电，并对大电容放电后再操作。",
      ],
      probableCauses: [
        {
          title: "后级模块或外设拉载导致供电/信号异常",
          likelihood: "高",
          reason: "结合你已完成的排查和最新反馈，先做“最小系统隔离测试”是最快定位故障点的方法。",
        },
        {
          title: "关键器件焊接不良（虚焊/连锡）或引脚接错",
          likelihood: "中",
          reason: "手工焊接与飞线调试中，隐蔽连锡和引脚偏移是最容易漏掉的根因。",
        },
      ],
      steps,
      nextPromptHint:
        "做完隔离测试后告诉我：断开外设后电压有没有恢复正常？具体测到多少伏？",
    };
  }

  // 优先匹配具体子系统（串口/通信、步进电机），避免“板子供电正常但串口不通”被通用“供电”词误判
  if (/串口|UART|TTL|波特率|通信|RS485|乱码|收不到/.test(text)) {
    const steps = [
      {
        id: "s1",
        title: "核对 TX / RX 是否交叉连接以及是否共地",
        instruction:
          "先给目标板和模块断电，再沿线核对模块 TX 到板子 RX、模块 RX 到板子 TX，以及两端 GND 是否接线。不做电气导通判断。",
        toolNeeded: "目视/无需工具",
        expectedNormal: "外观上 TX 与 RX 交叉，GND 接 GND，插头没有错位或松动。",
        ifAbnormal: "如发现接反或漏接共地，先保持断电并记下。更正接线、核对双方电平兼容后再上电。",
      },
      {
        id: "s2",
        title: "做 USB 转 TTL 模块自发自收回环测试",
        instruction:
          "拔掉目标板，只用一根杜邦线把 USB 转 TTL 模块自己的 TX 和 RX 短接，在电脑串口助手发任意字符看能否原样收到。",
        toolNeeded: "USB转TTL模块",
        expectedNormal: "发送什么字符，接收区立刻原样显示相同字符（证明驱动、端口和模块都正常）。",
        ifAbnormal: "收不到说明电脑驱动、COM 口选错或转换模块损坏，先排除电脑端问题。",
      },
      {
        id: "s3",
        title: "测量串口 TX 空闲电平与电平标准",
        instruction:
          "保持上电，万用表打到直流电压档，黑表笔接板子 GND，红表笔测板子串口 TX 引脚对地电压。",
        toolNeeded: "万用表",
        expectedNormal: "TTL 串口空闲时通常为高电平（约 3.3V 或 5V）；有数据发送时读数会轻微向下跳动。",
        ifAbnormal: "若一直为 0V，可能是引脚未初始化、板子未跑起程序，或电平模式不匹配（如实际为 RS232/RS485）。",
      },
    ];

    return {
      isDemo: true,
      mode: "diagnose",
      summary: "主板供电正常但串口无输出数据排查",
      safetyAlerts: [
        "【离线演示模式】插拔杜邦线前请核对 USB 转 TTL 模块的电平跳线帽（3.3V / 5V）与板子一致，避免 5V 信号灌入仅耐受 3.3V 的芯片引脚。",
      ],
      probableCauses: [
        {
          title: "TX/RX 接反或未连接共地（GND）",
          likelihood: "高",
          reason: "串口联调中超过一半的“收不到数据”都是 TX-TX 直连或漏接 GND 造成的。",
        },
        {
          title: "COM 口选错、波特率不匹配或驱动未就绪",
          likelihood: "中",
          reason: "串口助手选错端口号会完全静默；波特率错误则常表现为乱码或丢帧。",
        },
        {
          title: "主控芯片未正常运行或串口引脚配置不一致",
          likelihood: "低",
          reason: "如果板子复位脚被拉低、晶振未起振或固件未初始化该串口，TX 脚会一直无信号。",
        },
      ],
      steps,
      nextPromptHint:
        "试完告诉我：模块短接 TX-RX 自测能收到回显吗？板子 TX 对地测到多少伏？",
    };
  }

  // 场景 3：步进电机 / 外设异常
  if (/电机|步进|抖动|嗡嗡|驱动/.test(text)) {
    const steps = [
      {
        id: "s1",
        title: "断电用通断档确认步进电机两组线圈配对",
        instruction:
          "断开电机与驱动板连线，万用表打到蜂鸣档或电阻档，两两测量 4 根电机线，找出相互导通（阻值约几欧到十几欧）的两组线圈（A+/A- 与 B+/B-）。",
        toolNeeded: "万用表",
        expectedNormal: "4 根线能明确分成互不相通的 2 组，每组内部阻值相近。",
        ifAbnormal: "如果把原本同一组线圈拆散接错到 A/B 相，电机就会原地抖动不转；按实测线圈重新对应接入驱动板。",
      },
      {
        id: "s2",
        title: "核对细分拨码与电机接线外观",
        instruction:
          "保持断电，记录驱动板细分拨码的位置，和板上标示或使用说明比对。目视确认电机插头没有插歪或松动。",
        toolNeeded: "目视/无需工具",
        expectedNormal: "拨码与预期细分设置一致，插头完全插入，无明显脱线。",
        ifAbnormal: "发现设置不符或松动就先记录，未确定线圈配对前不要试着带电换线。",
      },
      {
        id: "s3",
        title: "测量驱动板 12V 供电在上电驱动时是否被拉低",
        instruction:
          "电机通电锁轴瞬间，万用表直流电压档测量驱动板电源输入端 12V 与 GND 之间电压。",
        toolNeeded: "万用表",
        expectedNormal: "保持在 11.5V～12.5V 稳定不跌落。",
        ifAbnormal: "电压明显掉到 10V 以下说明电源带载电流不足或线径过细，需换更大电流的 12V 电源。",
      },
    ];

    return {
      isDemo: true,
      mode: "diagnose",
      summary: "42 步进电机 12V 上电只嗡嗡抖动不转排查",
      safetyAlerts: [
        "【离线演示模式】严禁在驱动板带电状态下热插拔步进电机排线！带电插拔产生的反向电动势极易瞬间烧毁驱动芯片。",
      ],
      probableCauses: [
        {
          title: "四根电机线的 A/B 两相线圈接错顺序",
          likelihood: "高",
          reason: "不同厂家的步进电机线序颜色并不统一，A/B 相交叉错接时磁场来回拉扯，最典型现象就是原地嗡嗡抖动。",
        },
        {
          title: "启动脉冲频率过高导致电机失步堵转",
          likelihood: "中",
          reason: "步进电机没有加减速斜坡、直接给高频脉冲时转子跟不上磁场变化，只会在原地高频震动。",
        },
        {
          title: "驱动电流设置不当或 12V 电源电流不足",
          likelihood: "低",
          reason: "电流太小带不动转子，或者电源被拉低触发驱动芯片欠压保护重启。",
        },
      ],
      steps,
      nextPromptHint:
        "断电测完告诉我：哪两根线是一组导通的？驱动板 12V 供电通电时稳不稳定？",
    };
  }

  // 场景 1：电源发烫 / 短路 / 电压异常
  if (/发烫|短路|不亮|5V|3\.3V|稳压|1117|供电|电压/.test(text)) {
    const steps = [
      {
        id: "s1",
        title: "断电测电源对地是否短路",
        instruction:
          "完全断开 5V 供电，将万用表打到蜂鸣档（通断档），红黑表笔分别测量 5V-GND 以及 3.3V-GND。",
        toolNeeded: "万用表",
        expectedNormal: "蜂鸣器不持续长鸣（可能会因电容充电“滴”一声短响后停止），阻值通常大于几百欧姆。",
        ifAbnormal: "如果持续长鸣且阻值接近 0Ω，说明对应电源轨存在硬短路，切勿再次通电，优先排查贴片电容与稳压芯片引脚是否连锡。",
      },
      {
        id: "s2",
        title: "核对稳压芯片丝印与引脚方向",
        instruction:
          "断电目视检查稳压芯片（如 AMS1117）方向与焊盘是否反焊，不同封装引脚定义请务必核对官方 Datasheet，切勿凭感觉盲猜。",
        toolNeeded: "目视/无需工具",
        expectedNormal: "散热大焊盘和引脚与 PCB 丝印完全吻合，周围无锡珠、无桥接。",
        ifAbnormal: "若看见焊反或连锡，保持断电并记录位置；需返修并确认无短路后再上电。",
      },
      {
        id: "s3",
        title: "确认无短路后短时上电测输入/输出电压",
        instruction:
          "确认对地不短路后，将万用表打到直流电压档（20V 档），黑表笔接 GND，红表笔依次点测稳压芯片输入脚与输出脚电压。",
        toolNeeded: "万用表",
        expectedNormal: "输入端稳定在约 5.0V，输出端稳定在 3.2V～3.4V 且芯片常温微温。",
        ifAbnormal: "若输入被拉低或输出远低于 3.3V，说明后级芯片存在过流或芯片已损坏，需要逐个断开后级负载排查。",
      },
    ];

    return {
      isDemo: true,
      mode: "diagnose",
      summary: "5V 上电电源灯不亮且稳压芯片发烫排查",
      safetyAlerts: [
        "【离线演示模式】请保持断电状态！芯片几秒内发烫属于严重过流/短路征兆，查明短路点前切勿反复长时间通电以免烧毁芯片或铜箔。",
      ],
      probableCauses: [
        {
          title: "3.3V 或 5V 电源轨与 GND 存在焊锡连锡短路",
          likelihood: "高",
          reason: "刚焊接首次上电时最常见，后级短路会让稳压芯片瞬间进入限流保护并剧烈发热，同时拉灭电源灯。",
        },
        {
          title: "电源正负极接反或极性器件（LED/电解电容/二极管）焊反",
          likelihood: "中",
          reason: "极性反接会形成反向导通大电流，导致灯不亮且上游稳压器迅速升温。",
        },
        {
          title: "稳压芯片虚焊、焊反或本体已击穿损坏",
          likelihood: "低",
          reason: "若之前短暂过压/反接过，稳压芯片内部可能已经击穿导通。",
        },
      ],
      steps,
      nextPromptHint:
        "测完后把结果告诉我：5V-GND 和 3.3V-GND 蜂鸣档响不响？阻值大概多少欧？",
    };
  }

  // 通用兜底场景（任何自由输入的冷门故障）
  const fallbackSteps = [
    {
      id: "s1",
      title: "断电目视排查接线、极性与焊点",
      instruction:
        "先完全断电，仔细检查电源正负极、接插件插针有无错位，以及新焊器件有无连锡、虚焊或反向；不确定的芯片引脚请对照官方数据手册核实。",
      toolNeeded: "目视/无需工具",
      expectedNormal: "接线牢靠无错位，焊点干净无桥接，板面无烧焦变色痕迹。",
      ifAbnormal: "若看到错接、桥接或烧焦，保持断电并记录位置；先处理异常再复查，不要反复上电。",
    },
    {
      id: "s2",
      title: "逐级测量核心供电电压是否正常",
      instruction:
        "确认电源对地不短路后通电，用万用表直流电压档依次测量总输入电压和各级稳压输出电压（如 5V / 3.3V）。",
      toolNeeded: "万用表",
      expectedNormal: "各级供电电压落在标称值 ±5% 范围内且稳定无剧烈跳变。",
      ifAbnormal: "若某一级电压明显偏低或为 0V，先断开该级后级负载排查短路或前级供电问题。",
    },
  ];

  return {
    isDemo: true,
    mode: "diagnose",
    summary: req.description.trim().slice(0, 32) || "上传图片硬件故障基础排查",
    safetyAlerts: [
      "【离线演示模式】动手接线、拨插排线或测电阻通断档前，请务必先断开电源！若需要针对你这张图/具体板卡做深度实时推理，可在右上角切换回“在线 AI 模式”。",
    ],
    probableCauses: [
      {
        title: "供电异常或接触不良（虚焊/接插件松动）",
        likelihood: "高",
        reason: "硬件调试中“先查电、再查线、最后查信号”能最快排除 70% 的基础故障。",
      },
      {
        title: "外设/芯片引脚定义核对偏差或配置不匹配",
        likelihood: "中",
        reason: "不同批次模块丝印与引脚顺序偶有差异，需结合实测电压和芯片手册核实。",
      },
    ],
    steps: fallbackSteps,
    nextPromptHint:
      "测完后告诉我：各级供电电压实测是多少伏？或者切换右上角“在线 AI 模式”获取针对你描述/图片的实时诊断！",
  };
}
