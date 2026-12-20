import { useEffect, useState, type CSSProperties } from "react";
import { textFrame, type TextItem } from "./textTrack.ts";

/**
 * Bitta matn elementini berilgan paytda chizadi (ko'rinish eksportdagi ASS bilan bir xil qoidadan).
 * Ota element `container-type: size` bo'lishi kerak: o'lcham kadrning qisqa tomoniga nisbatan (cqmin).
 */
export function TextOverlay({ item, time }: { item: TextItem; time: number }) {
  const frame = textFrame(item, time);
  if (!frame) return null;
  const style = {
    top: `${item.y * 100}%`,
    color: item.color,
    opacity: frame.opacity,
    transform: `translate(-50%, -50%) scale(${frame.scale})`,
    ["--text-size" as string]: item.size,
  } as CSSProperties;
  return (
    <span className="ve-screen__text" style={style}>
      {frame.parts.map((part, index) => (
        <span
          key={index}
          className={part.scale !== 1 || item.animation === 401 ? "ve-screen__text-part" : undefined}
          style={{ opacity: part.opacity, transform: part.scale !== 1 ? `scale(${part.scale})` : undefined }}
        >
          {part.text}
        </span>
      ))}
    </span>
  );
}

const LOOP = 3.2;
const SHOW = 2.6;

/** Effektlar kutubxonasidagi kartochka va katta namuna: animatsiya takrorlanib turadi. */
export function TextEffectPreview({ animation, text, size, className, animate = true }: { animation: TextItem["animation"]; text: string; size: number; className?: string; animate?: boolean }) {
  const [time, setTime] = useState(animate ? 0 : 1.2);

  useEffect(() => {
    if (!animate) return;
    let frame = 0;
    const started = performance.now();
    const tick = (now: number) => {
      setTime(((now - started) / 1000) % LOOP);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [animate]);

  const item: TextItem = { id: "preview", text, start: 0, end: SHOW, animation, y: 0.5, size, color: "#ffffff" };
  return (
    <span className={`ve-text-preview ${className ?? ""}`}>
      <TextOverlay item={item} time={Math.min(time, SHOW - 0.001)} />
    </span>
  );
}
