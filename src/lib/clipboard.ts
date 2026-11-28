/**
 * 兼容现代浏览器与跨源 iframe（如魔搭创空间 ms.show）的文本复制工具：
 * 优先调用 navigator.clipboard.writeText，受权限策略拦截时自动降级为临时 textarea 复制。
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 跨源 iframe 或非 HTTPS 环境可能拦截 Clipboard API，继续尝试降级方案
    }
  }

  if (typeof document === "undefined") return false;
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
