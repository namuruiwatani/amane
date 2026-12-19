import { useEffect, useRef } from "react";
import { audioPlayer } from "../music/audioPlayer.ts";

interface AtmosphericRainCanvasProps {
  mouseRef: React.MutableRefObject<{
    x: number;
    y: number;
    vx: number;
    vy: number;
  }>;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  alpha: number;
  kind: "thread" | "mote" | "petal";
  size: number;
  angle: number;
  spin: number;
  phase: number;
}

export function AtmosphericRainCanvas({
  mouseRef,
}: AtmosphericRainCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = width < 768 ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const total = width < 768 ? 16 : 26;
    const particles: Particle[] = [];
    for (let i = 0; i < total; i++) {
      const mod = i % 5;
      const kind: Particle["kind"] =
        mod === 0 ? "petal" : mod === 1 ? "mote" : "thread";
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx:
          kind === "thread"
            ? -0.2 - Math.random() * 0.14
            : kind === "petal"
              ? -0.32 - Math.random() * 0.3
              : (Math.random() - 0.5) * 0.18,
        vy:
          kind === "thread"
            ? 1.15 + Math.random() * 1.35
            : kind === "petal"
              ? 0.4 + Math.random() * 0.42
              : -0.12 - Math.random() * 0.22,
        len: kind === "thread" ? 15 + Math.random() * 28 : 0,
        alpha:
          kind === "thread"
            ? 0.04 + Math.random() * 0.05
            : kind === "petal"
              ? 0.14 + Math.random() * 0.16
              : 0.07 + Math.random() * 0.1,
        kind,
        size:
          kind === "petal"
            ? 4.2 + Math.random() * 4.6
            : 0.85 + Math.random() * 1.2,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.022,
        phase: Math.random() * Math.PI * 2,
      });
    }

    let rafId = 0;
    let time = 0;
    let lastNow = performance.now();
    let isVisible = !document.hidden;
    const onVisibility = () => {
      isVisible = !document.hidden;
      if (isVisible) lastNow = performance.now();
    };
    document.addEventListener("visibilitychange", onVisibility);

    const render = (now: number) => {
      rafId = requestAnimationFrame(render);
      if (!isVisible) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;
      const frameScale = dt * 60;
      time += dt;
      ctx.clearRect(0, 0, width, height);
      const audio = audioPlayer.sampleMotionEnergy(time);
      const energyBoost =
        (1 + (audio.active ? audio.energy * 0.45 : 0)) * frameScale;
      const wind =
        (mouseRef.current.x - 0.5) * 0.42 + mouseRef.current.vx * 0.012;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.phase += dt;
        p.angle += p.spin * energyBoost;

        if (p.kind === "petal") {
          p.x += (p.vx + Math.sin(p.phase) * 0.36 + wind * 0.8) * energyBoost;
          p.y += (p.vy + Math.cos(p.phase * 0.8) * 0.14) * energyBoost;
        } else {
          p.x += (p.vx + wind * (p.kind === "thread" ? 1 : 0.45)) * energyBoost;
          p.y += p.vy * energyBoost;
        }

        if (p.y > height + 40) {
          p.y = -32;
          p.x = Math.random() * width;
        } else if (p.y < -40) {
          p.y = height + 32;
          p.x = Math.random() * width;
        }
        if (p.x < -32) p.x = width + 32;
        if (p.x > width + 32) p.x = -32;

        if (p.kind === "thread") {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + (p.vx + wind * 0.4) * 3.8, p.y + p.len);
          ctx.strokeStyle = `rgba(24, 28, 34, ${p.alpha})`;
          ctx.lineWidth = 0.65;
          ctx.stroke();
        } else if (p.kind === "petal") {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.angle);
          ctx.scale(1, 0.55 + 0.35 * Math.sin(p.phase * 1.4));
          ctx.beginPath();
          ctx.moveTo(-p.size, 0);
          ctx.quadraticCurveTo(0, -p.size * 0.85, p.size, 0);
          ctx.quadraticCurveTo(0, p.size * 0.55, -p.size, 0);
          ctx.fillStyle = `rgba(182, 190, 200, ${p.alpha})`;
          ctx.strokeStyle = `rgba(52, 58, 66, ${p.alpha * 0.85})`;
          ctx.lineWidth = 0.6;
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(62, 70, 78, ${p.alpha})`;
          ctx.fill();
        }
      }
    };

    rafId = requestAnimationFrame(render);
    window.addEventListener("resize", resize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [mouseRef]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-27"
    />
  );
}
