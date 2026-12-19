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
      for (const side of [1, -1]) {
        pen.save();
        if (side < 0) {
          pen.translate(width, 0);
          pen.scale(-1, 1);
        }
        const edge = width / 2 - 355;
        for (let line = 0; line < 13; line++) {
          const y = 43 + line * 34;
          const bend = edge * (0.24 + ((line * 7) % 5) * 0.08);
          const offset = (line < 6 ? 1 : -1) * (35 + line % 4 * 13);
          const end = line % 3 === 0 ? edge + 40 : bend + Math.abs(offset) + 35;
          pen.beginPath();
          pen.moveTo(0, y);
          pen.lineTo(bend, y);
          pen.lineTo(bend + Math.abs(offset), y + offset);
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
