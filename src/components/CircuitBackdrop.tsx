"use client";

import { useEffect, useRef } from "react";

export function CircuitBackdrop() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    function draw(surface: HTMLCanvasElement, pen: CanvasRenderingContext2D) {
      const width = surface.clientWidth;
      const height = surface.clientHeight;
      if (!width || !height) return;
      const scale = Math.min(devicePixelRatio, 2);
      surface.width = width * scale;
      surface.height = height * scale;
      pen.setTransform(scale, 0, 0, scale, 0, 0);
      pen.clearRect(0, 0, width, height);

      // 居中主内容区为 max-w-3xl（半宽 384px），预留 26px 安全留白，绝不侵入文字与输入框
      const edge = Math.max(0, width / 2 - 410);
      if (edge < 40) return;

      const maxEnd = edge - 6;
      for (const side of [1, -1]) {
        pen.save();
        if (side < 0) {
          pen.translate(width, 0);
          pen.scale(-1, 1);
        }
        for (let line = 0; line < 13; line++) {
          const y = 43 + line * 34;
          const bend = edge * (0.24 + ((line * 7) % 5) * 0.08);
          const rawOffset = (line < 6 ? 1 : -1) * (35 + (line % 4) * 13);
          const maxDiag = Math.max(0, maxEnd - bend - 4);
          const diagRun = Math.min(Math.abs(rawOffset), maxDiag);
          const offset = Math.sign(rawOffset) * diagRun;
          const rawEnd = line % 3 === 0 ? maxEnd : bend + diagRun + 24;
          const end = Math.min(maxEnd, rawEnd);
          pen.beginPath();
          pen.moveTo(0, y);
          pen.lineTo(bend, y);
          pen.lineTo(bend + diagRun, y + offset);
          pen.lineTo(end, y + offset);
          pen.strokeStyle = line % 3 === 0 ? "#619bff" : "#afcbfa";
          pen.lineWidth = line % 3 === 0 ? 2 : 1;
          pen.stroke();
          pen.beginPath();
          pen.arc(end, y + offset, 4, 0, Math.PI * 2);
          pen.fillStyle = "#eef7ff";
          pen.fill();
          pen.stroke();
        }
        pen.restore();
      }
    }

    const observer = new ResizeObserver(() => draw(canvas, ctx));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="circuit-traces" aria-hidden="true">
      <canvas ref={ref} className="h-full w-full" />
    </div>
  );
}
