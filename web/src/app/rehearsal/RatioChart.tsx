"use client";

import { useEffect, useRef } from "react";

import styles from "./rehearsal.module.css";

const ticks = [200, 175, 150, 125, 100];

export function RatioChart({ values, threshold, active }: {
  values: readonly number[];
  threshold: number;
  active: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    function draw() {
      if (!canvas) return;
      const context = canvas.getContext("2d");
      if (!context) return;

      const { width, height } = canvas.getBoundingClientRect();
      if (!width || !height) return;
      const resolution = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * resolution);
      canvas.height = Math.round(height * resolution);
      context.scale(resolution, resolution);

      const left = 44;
      const right = width - 16;
      const top = 17;
      const bottom = height - 27;
      const yAt = (value: number) => bottom - (value - 100) / 105 * (bottom - top);
      const points = values.map((value, index) => ({
        x: left + 7 + index / (values.length - 1) * (right - left - 14),
        y: yAt(value),
        value,
      }));
      const first = points[0];
      const last = points[points.length - 1];
      if (!first || !last) return;

      function drawLine(x: number, y: number, endX: number, endY: number, color: string) {
        if (!context) return;
        context.beginPath();
        context.strokeStyle = color;
        context.moveTo(x, y);
        context.lineTo(endX, endY);
        context.stroke();
      }

      const thresholdY = yAt(threshold);
      const danger = context.createLinearGradient(0, thresholdY, 0, bottom);
      danger.addColorStop(0, "rgba(255, 143, 127, .10)");
      danger.addColorStop(1, "rgba(255, 143, 127, .02)");
      context.fillStyle = danger;
      context.fillRect(left, thresholdY, right - left, bottom - thresholdY);

      context.font = "11px ui-monospace, monospace";
      context.fillStyle = "#9aa69e";
      context.textBaseline = "middle";
      for (const tick of ticks) {
        const y = yAt(tick);
        context.fillText(`${tick}%`, 0, y);
        drawLine(left, y, right, y, "#29332e");
      }

      context.setLineDash([5, 5]);
      drawLine(left, thresholdY, right, thresholdY, "#d58a7b");
      context.setLineDash([]);

      const area = context.createLinearGradient(0, top, 0, bottom);
      area.addColorStop(0, "rgba(205, 245, 139, .22)");
      area.addColorStop(1, "rgba(205, 245, 139, .015)");
      context.beginPath();
      context.moveTo(first.x, first.y);
      points.slice(1).forEach(point => context.lineTo(point.x, point.y));
      context.lineTo(last.x, bottom);
      context.lineTo(first.x, bottom);
      context.closePath();
      context.fillStyle = area;
      context.fill();

      context.beginPath();
      context.moveTo(first.x, first.y);
      points.slice(1).forEach(point => context.lineTo(point.x, point.y));
      context.lineWidth = 2;
      context.lineJoin = "round";
      context.strokeStyle = "#cdf58b";
      context.stroke();
      context.lineWidth = 1;

      for (const [index, point] of points.entries()) {
        const color = point.value < threshold ? "#ffa292" : "#cdf58b";
        if (index === active) {
          drawLine(point.x, point.y, point.x, bottom, "#667768");
          context.beginPath();
          context.arc(point.x, point.y, 9, 0, 2 * Math.PI);
          context.fillStyle = color + "30";
          context.fill();
        }
        context.beginPath();
        context.arc(point.x, point.y, index === active ? 4 : 3, 0, 2 * Math.PI);
        context.fillStyle = color;
        context.fill();
      }

      const endLabel = width < 460 ? "Repaid" : "After repayment";
      context.fillStyle = "#9aa69e";
      context.textBaseline = "bottom";
      context.textAlign = "left";
      context.fillText("Opening", left, height);
      context.textAlign = "center";
      context.fillText("Price drop", (left + right) / 2, height);
      context.textAlign = "right";
      context.fillText(endLabel, right, height);
    }

    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    draw();
    return () => observer.disconnect();
  }, [values, threshold, active]);

  return (
    <canvas
      ref={canvasRef}
      className={styles.chart}
      role="img"
      aria-label={`Three recorded collateral ratios: ${values.join("%, ")}%. Liquidation threshold: ${threshold}%.`}
    />
  );
}
