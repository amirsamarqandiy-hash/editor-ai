import { useEffect, useMemo, useState } from "react";
import { karaokeState, karaokeWords } from "./karaoke.ts";

/**
 * Karaoke qatori (405): so'zlar o'z vaqtida rangga kiradi, hozirgi so'z biroz kattalashadi.
 * Kattalashish font-size bilan (transform emas): qator kengayadi va so'z qo'shnilarini yopmaydi — eksportdagi ASS ham shunday.
 */
export function KaraokeLine({ text, start, end, time }: { text: string; start: number; end: number; time: number }) {
  const words = useMemo(() => karaokeWords(text, start, end), [text, start, end]);
  const states = karaokeState(words, time);
  return (
    <>
      {states.map((word, index) => (
        <span key={index}>
          {index > 0 && " "}
          <span className={word.on ? "ve-karaoke__word is-on" : "ve-karaoke__word"} style={word.scale !== 1 ? { fontSize: `${word.scale}em` } : undefined}>
            {word.text}
          </span>
        </span>
      ))}
    </>
  );
}

const SAMPLE = "Bugun yangi kolleksiya";
const LOOP = 3;

/** Effektlar kutubxonasidagi kartochka va katta namuna uchun: karaoke qatori takrorlanib turadi. */
export function KaraokePreview({ className, size }: { className?: string; size: number }) {
  const [time, setTime] = useState(0);
  useEffect(() => {
    let frame = 0;
    const started = performance.now();
    const tick = (now: number) => {
      setTime(((now - started) / 1000) % LOOP);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <span className={`ve-text-preview ${className ?? ""}`}>
      <span className="ve-screen__subtitle ve-screen__subtitle--karaoke ve-karaoke-sample" style={{ ["--sub-color" as string]: "#ffd60a", ["--sample-size" as string]: size }}>
        <KaraokeLine text={SAMPLE} start={0} end={LOOP - 0.3} time={time} />
      </span>
    </span>
  );
}
