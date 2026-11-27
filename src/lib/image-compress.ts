export const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024; // 单张原图上限 15MB（压缩前）

export function validateImageFile(file: {
  type: string;
  size: number;
}): { ok: true } | { ok: false; error: string } {
  if (!(ALLOWED_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return {
      ok: false,
      error: "仅支持 JPG、PNG 或 WebP 格式的图片文件，请重新选择。",
    };
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    return {
      ok: false,
      error: "单张原图过大（超过 15MB），请换一张较小的照片或截图。",
    };
  }
  return { ok: true };
}

export function computeScaledDimensions(
  width: number,
  height: number,
  maxEdge = 1280,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) {
    return { width: maxEdge, height: maxEdge };
  }
  const longest = Math.max(width, height);
  if (longest <= maxEdge) {
    return { width, height };
  }
  const ratio = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

/**
 * 在浏览器端将上传照片等比压缩到长边 <= 1280px 的 JPEG Data URL：
 * 1) 保留芯片丝印与焊点清晰度；2) 贴合 DeepSeek 单图 1024 Token 上限，省流量且大幅提速。
 */
export async function compressImageFile(
  file: File,
  maxEdge = 1280,
  quality = 0.8,
): Promise<string> {
  const check = validateImageFile(file);
  if (!check.ok) {
    throw new Error(check.error);
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("无法读取该图片文件，请确认图片未损坏。"));
      el.src = objectUrl;
    });

    const target = computeScaledDimensions(img.naturalWidth, img.naturalHeight, maxEdge);
    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("当前浏览器环境不支持图片压缩，请换用 Chrome / Edge 浏览器。");
    }

    // 透明 PNG 填充白底，防止转为 JPEG 后变黑影响电路图识别
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.drawImage(img, 0, 0, target.width, target.height);

    return canvas.toDataURL("image/jpeg", quality);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
