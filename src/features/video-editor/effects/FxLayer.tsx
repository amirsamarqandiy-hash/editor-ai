import { useEffect, useRef, type RefObject } from "react";
import type { ChainItem } from "./catalog";
import { FxRenderer } from "./webgl/renderer";
import type { TransitionPart } from "./transitions/transitions";

const NO_PARTS: readonly TransitionPart[] = [];

type Props = {
  video: RefObject<HTMLVideoElement | null>;
  chain: readonly ChainItem[];
  /** Klip boshidan soniya (eksportdagi FFmpeg `t` bilan bir xil). */
  localTime: number;
  /** Shu klipdagi o'tish oynalari. */
  parts?: readonly TransitionPart[];
  onUnavailable?: () => void;
};

/** Kuchsiz kompyuter uchun: jonli ko'rinish uzun tomoni 720 pikseldan oshmaydi va ~30 kadr/soniya chiziladi. */
const MAX_SIDE = 720;
const FRAME_MS = 1000 / 30;

/**
 * Video ustidagi WebGL qatlami: effektlar zanjiri bo'lsa, video kadrini shaderlardan o'tkazib chizadi.
 * Butun videoni qayta render qilmaydi — faqat ekrandagi kadr.
 */
export function FxLayer({ video, chain, localTime, parts = NO_PARTS, onUnavailable }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ chain, localTime, parts });
  useEffect(() => {
    latest.current = { chain, localTime, parts };
  }, [chain, localTime, parts]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: FxRenderer;
    try {
      renderer = new FxRenderer(canvas);
    } catch {
      onUnavailable?.();
      return;
    }
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < FRAME_MS) return;
      last = now;
      const el = video.current;
      if (!el || el.readyState < 2 || !el.videoWidth) return;
      const box = canvas.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, MAX_SIDE / Math.max(box.width, box.height, 1));
      const width = Math.max(2, Math.round(box.width * ratio));
      const height = Math.max(2, Math.round(box.height * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      try {
        renderer.render(el, el.videoWidth, el.videoHeight, latest.current.chain, latest.current.localTime, latest.current.parts);
      } catch (error) {
        console.error("[effects]", error);
        cancelAnimationFrame(frame);
        onUnavailable?.();
      }
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      renderer.dispose();
    };
  }, [video, onUnavailable]);

  return <canvas ref={canvasRef} className="ve-screen__fx" aria-hidden="true" />;
}
