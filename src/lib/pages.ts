export const isPages = process.env.NEXT_PUBLIC_PAGES === "true";

export function openStudio() {
  window.open("https://www.modelscope.cn/studios/zyynoah/debugmate-ai", "_blank", "noopener,noreferrer");
}
