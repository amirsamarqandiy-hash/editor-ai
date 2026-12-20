import { useEffect, useRef } from "react";
import type { ChainItem } from "../catalog";
import { demoParts, drawScene, previewEngine } from "./previewEngine";

type Props = {
  chain: readonly ChainItem[];
  /** O'tish namunasi: shu o'tish sikl o'rtasida ko'rsatiladi. */
  transition?: { id: number; duration: number };
  width: number;
  height: number;
  /** false — harakatsiz kadr (masalan, hali tayyor bo'lmagan effekt). */
  animate?: boolean;
  className?: string;
};

/** Effektning animatsion namunasi: ko'rinib turganda umumiy dvigatelga ulanadi, ko'rinmasa — to'xtaydi. */
export function EffectPreview({ chain, transition, width, height, animate = true, className }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chainRef = useRef(chain);
  const partsRef = useRef(transition ? demoParts(transition.id, transition.duration) : []);
  useEffect(() => {
    chainRef.current = chain;
    partsRef.current = transition ? demoParts(transition.id, transition.duration) : [];
  }, [chain, transition]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!animate) {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        drawScene(ctx, width, height, 0.4);
        ctx.fillStyle = "rgba(0,0,0,0.45)";
        ctx.fillRect(0, 0, width, height);
      }
      return;
    }
    let unregister: (() => void) | null = null;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !unregister) unregister = previewEngine().register(canvas, () => chainRef.current, () => partsRef.current);
      if (!entry.isIntersecting && unregister) {
        unregister();
        unregister = null;
      }
    });
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      unregister?.();
    };
  }, [animate, width, height]);

  return <canvas ref={canvasRef} width={width} height={height} className={className} aria-hidden="true" />;
}
