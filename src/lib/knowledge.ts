export type KnowledgeCategory =
  | "全部"
  | "电源供电"
  | "通信接口"
  | "焊接与上电"
  | "电机与外设";

export const KNOWLEDGE_CATEGORIES: readonly KnowledgeCategory[] = [
  "全部",
  "电源供电",
  "通信接口",
  "焊接与上电",
  "电机与外设",
] as const;

export interface HardwareGuide {
  id: string;
  title: string;
  category: Exclude<KnowledgeCategory, "全部">;
  severity: "高危" | "高频" | "进阶";
  summary: string;
  safetyFirst: string;
  quickChecks: readonly string[];
  tags: readonly string[];
  promptTemplate: string;
}

export const HARDWARE_GUIDES: readonly HardwareGuide[] = [
  {
    id: "power-short-hot",
    title: "5V / 3.3V 上电电源灯不亮且稳压芯片发烫",
    category: "电源供电",
    severity: "高危",
    summary: "新焊板卡首次上电最常见的过流短路故障，几秒内 LDO 或 DC-DC 剧烈升温。",
    safetyFirst: "立即断开供电！未排除对地硬短路前，切勿反复长时间通电以免烧断铜箔或击穿芯片。",
    quickChecks: [
      "完全断电，万用表蜂鸣档测 5V-GND、3.3V-GND 是否持续长鸣短路",
      "重点排查贴片滤波电容、稳压芯片引脚和 USB 接口附近有无焊锡桥接连锡",
      "核对稳压芯片、二极管及电解电容丝印方向是否焊反",
    ],
    tags: ["刚焊完首次上电", "电源灯不亮", "芯片/板子发烫"],
    promptTemplate:
      "刚焊完的 5V 转 3.3V 板卡首次上电后电源灯不亮，几秒内稳压芯片（AMS1117-3.3）明显发烫，已立刻断电，请帮我按安全顺序排查。",
  },
  {
    id: "ldo-low-voltage",
    title: "LDO 输出电压偏低（如 3.3V 实测仅 1.2V～2.4V）",
    category: "电源供电",
    severity: "高频",
    summary: "电源灯微亮或 MCU 无法启动，稳压输出被明显拉低，芯片微温或发热。",
    safetyFirst: "带电测电压时表笔勿同时碰触相邻两脚造成人为短路。",
    quickChecks: [
      "先测稳压芯片输入端电压是否跌落（排查前端电源带载能力或输入线压降）",
      "断开后级可疑模块或跳线帽，测试空载时输出电压能否恢复 3.3V",
      "检查输入/输出退耦电容是否漏焊、虚焊导致 LDO 自激振荡",
    ],
    tags: ["输出电压偏低"],
    promptTemplate:
      "5V 输入正常，但板子 3.3V 稳压输出实测只有 1.8V 左右，稳压芯片微热，主控无法正常启动，请问如何分段排查？",
  },
  {
    id: "uart-no-data",
    title: "UART 串口接线后完全收不到数据或乱码",
    category: "通信接口",
    severity: "高频",
    summary: "主板供电正常，连接 USB 转 TTL 模块后电脑串口助手无打印或满屏乱码。",
    safetyFirst: "插拔杜邦线前核对 USB 转 TTL 模块的 3.3V / 5V 电平跳线，避免 5V 灌入 3.3V 引脚。",
    quickChecks: [
      "确认 TX↔RX 交叉连接且板卡与转换模块的 GND 已可靠共地",
      "拔掉板子，将 USB 转 TTL 自身 TX 与 RX 短接做自发自收回环测试",
      "核对 COM 端口号、波特率（如 115200）及空闲时板子 TX 对地电平",
    ],
    tags: ["串口/通信不通"],
    promptTemplate:
      "板子供电和指示灯正常，接上 USB 转 TTL 模块后串口助手设 115200 波特率完全收不到任何数据，请帮我一步步排查。",
  },
  {
    id: "i2c-spi-no-ack",
    title: "I2C 传感器无应答（NACK）或读取全为 0xFF",
    category: "通信接口",
    severity: "进阶",
    summary: "接上 OLED 屏幕或温湿度传感器后通信超时，读不到设备 ID。",
    safetyFirst: "先确认传感器供电规格（部分传感器仅支持 3.3V，接 5V 会瞬间损坏）。",
    quickChecks: [
      "测量传感器 VCC-GND 供电电压，以及 SDA / SCL 空闲对地电压是否为上拉高电平",
      "确认 I2C 总线是否接了 4.7kΩ～10kΩ 上拉电阻，且 SDA/SCL 没有接反",
      "对照模块手册核实 7 位设备地址及地址选择引脚（ADDR/SA0）的接法",
    ],
    tags: ["串口/通信不通"],
    promptTemplate:
      "给主控接了一个 I2C 传感器模块，供电 3.3V 正常，但程序扫描不到设备地址且总是无应答（NACK），请帮我排查。",
  },
  {
    id: "smd-solder-defects",
    title: "手工焊接贴片板卡后偶发不工作 / 轻按板子才正常",
    category: "焊接与上电",
    severity: "高频",
    summary: "典型冷焊、虚焊或芯片引脚浮空问题，轻轻按压芯片或排针时现象会变化。",
    safetyFirst: "使用电烙铁补焊前务必彻底断电，并对大电解电容充分放电。",
    quickChecks: [
      "斜光目视检查密脚 IC（QFP/SOP）每个引脚与焊盘结合处是否呈平滑弯月面",
      "断电用万用表通断档轻触芯片引脚肩部与对应外围走线测试点，排查隐性虚焊",
      "检查电源指示 LED、按键、排母底座有无立碑或单端脱焊",
    ],
    tags: ["刚焊完首次上电", "反复重启"],
    promptTemplate:
      "刚手工焊完一块贴片控制板，上电后时好时坏，用手轻轻按一下主控芯片附近偶尔能正常工作，怀疑有虚焊，怎么精准定位？",
  },
  {
    id: "mcu-boot-reset-loop",
    title: "板子上电反复重启或下载器无法识别芯片",
    category: "焊接与上电",
    severity: "高频",
    summary: "通电后指示灯周期闪烁复位，或者 ST-Link / DAP-Link 提示找不到目标芯片。",
    safetyFirst: "连接下载器时确认目标板与下载器共地，且避免双电源冲突供电。",
    quickChecks: [
      "测量复位脚（NRST）电平是否被外部按键短路或下拉异常，确认正常应为高电平",
      "核对 BOOT0/BOOT1 启动引脚跳线状态以及 SWDIO/SWCLK 接线是否松动",
      "排查外设瞬间拉电流（如继电器/Wi-Fi 模块发射）是否导致供电跌落触发欠压复位",
    ],
    tags: ["反复重启"],
    promptTemplate:
      "主控板上电后指示灯每隔 2 秒闪一下疑似反复重启，而且连接下载器也识别不到芯片，请问按什么顺序检查？",
  },
  {
    id: "stepper-vibrate-no-spin",
    title: "两相四线步进电机上电只嗡嗡抖动不转动",
    category: "电机与外设",
    severity: "高频",
    summary: "给驱动板送脉冲后电机轴在原地高频颤动不走步，驱动芯片温热。",
    safetyFirst: "严禁在驱动板带电状态下热插拔步进电机排线！反电动势极易瞬间烧毁驱动芯片。",
    quickChecks: [
      "断电拔下电机线，用万用表通断/电阻档两两找出导通的两组线圈（A+/A- 与 B+/B-）",
      "降低启动脉冲频率并核对驱动板细分拨码与使能（ENA）引脚电平",
      "通电锁轴瞬间测量 12V/24V 驱动供电是否被拉低跌落",
    ],
    tags: ["电机/外设异常"],
    promptTemplate:
      "接了一颗 42 两相四线步进电机和驱动板，12V 上电发脉冲后电机轴只在原地嗡嗡抖动不转动，驱动芯片微热，请帮我排查。",
  },
  {
    id: "relay-motor-interference",
    title: "继电器吸合或电机启动瞬间，主板死机或屏幕花屏",
    category: "电机与外设",
    severity: "进阶",
    summary: "空载测试完全正常，一旦带动感性负载动作就触发主控复位或显示乱码。",
    safetyFirst: "涉及强电或 24V 感性负载时注意高低压隔离，操作前确认安全断开主电源。",
    quickChecks: [
      "核对继电器线圈或直流电机两端是否并联了续流二极管（反向吸收尖峰电压）",
      "确认大电流驱动电源与单片机控制电源是否分开走线、单点共地",
      "在主控 3.3V/5V 电源入口增加 100uF 电解电容 + 100nF 瓷片退耦电容滤波",
    ],
    tags: ["电机/外设异常", "反复重启"],
    promptTemplate:
      "控制板空载运行完全正常，但只要继电器一吸合或者直流电机一启动，主控就会立刻重启或屏幕花屏，怎么从硬件上根治？",
  },
];

export function filterHardwareGuides(
  guides: readonly HardwareGuide[],
  category: KnowledgeCategory,
  keyword: string,
): HardwareGuide[] {
  const q = keyword.trim().toLowerCase();
  return guides.filter((guide) => {
    if (category !== "全部" && guide.category !== category) {
      return false;
    }
    if (!q) return true;
    const text = [
      guide.title,
      guide.category,
      guide.summary,
      guide.safetyFirst,
      guide.quickChecks.join(" "),
      guide.tags.join(" "),
    ]
      .join(" ")
      .toLowerCase();
    return text.includes(q);
  });
}
