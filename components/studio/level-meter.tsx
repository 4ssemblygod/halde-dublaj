"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const BARS = 32;

export function LevelMeter({
  analyser,
  variant = "primary",
  className,
}: {
  analyser: AnalyserNode | null;
  variant?: "primary" | "record";
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const g = canvas.getContext("2d");
    if (!g) return;

    const styles = getComputedStyle(document.documentElement);
    const active = styles.getPropertyValue(variant === "record" ? "--record" : "--primary").trim();
    const idle = styles.getPropertyValue("--muted").trim();
    const data = new Uint8Array(analyser?.frequencyBinCount ?? BARS);
    let raf = 0;

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      if (analyser) analyser.getByteFrequencyData(data);

      const gap = 3;
      const barW = (w - gap * (BARS - 1)) / BARS;
      for (let i = 0; i < BARS; i++) {
        const bin = Math.floor((i / BARS) * data.length * 0.75);
        const value = analyser ? data[bin] / 255 : 0;
        const barH = Math.max(3, value * h);
        g.fillStyle = value > 0.04 ? active : idle;
        g.globalAlpha = 0.4 + value * 0.6;
        g.beginPath();
        g.roundRect(i * (barW + gap), (h - barH) / 2, barW, barH, 2);
        g.fill();
      }
      g.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [analyser, variant]);

  return <canvas ref={canvasRef} aria-hidden="true" className={cn("h-12 w-full", className)} />;
}
