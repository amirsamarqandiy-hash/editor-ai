import type { CSSProperties } from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Background } from "./Background";
import { parseStat } from "./parseStat";
import { useOutro } from "./useOutro";
import { BEAT, FONT, MAX_ITEMS, type Motion2dProps } from "./types";

/*
 * Uchta 2D shablon. Asosiy zarba BEAT.hit da (ovozdagi "bum" bilan birga), ikkinchi elementlar shuvillash bilan,
 * BEAT.pop da kichik urg'u, oxirida yakuniy so'nish.
 */

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Uzun so'z kadrdan chiqib ketmasligi uchun shrift o'lchami. */
function fitSize(text: string, width: number, maxSize: number, share = 0.86) {
  const longest = Math.max(4, ...text.split(/\s+/).map((word) => word.length));
  return Math.min(maxSize, (width * share) / (longest * 0.62));
}

function usePop(start: number, damping = 11) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - start, fps, config: { damping, stiffness: 170, mass: 0.8 } });
}

// ---------- 1) Kinetik sarlavha ----------
function KineticTitle({ title, subtitle, accent, text }: Motion2dProps) {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const unit = Math.min(width, height) / 100;
  const words = title.trim().split(/\s+/).filter(Boolean).slice(0, 8);
  const size = fitSize(title, width, unit * (height > width ? 15 : 13));
  const lineDraw = interpolate(frame, [4, BEAT.hit - 4], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const sub = usePop(BEAT.whoosh + 6, 14);
  const bar = interpolate(frame, [BEAT.whoosh, BEAT.whoosh + 18], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const accentPop = usePop(BEAT.pop, 9);
  const float = Math.sin(frame / 22) * unit * 0.6;

  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", fontFamily: FONT, padding: unit * 7 }}>
      {/* Zarbadan oldin: markazdan chiziq tortiladi */}
      <div style={{ position: "absolute", top: height / 2, left: width / 2 - (width * 0.4 * lineDraw), width: width * 0.8 * lineDraw, height: unit * 0.35, background: accent, opacity: frame < BEAT.hit ? 1 : 0, boxShadow: `0 0 ${unit * 3}px ${accent}` }} />

      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: `0 ${size * 0.28}px`, transform: `translateY(${float}px)` }}>
        {words.map((word, index) => {
          const start = BEAT.hit - 2 + index * 4;
          const progress = spring({ frame: frame - start, fps, config: { damping: 10, stiffness: 200, mass: 0.7 } });
          const isLast = index === words.length - 1;
          return (
            <span
              key={`${word}-${index}`}
              style={{
                position: "relative",
                display: "inline-block",
                fontSize: size,
                fontWeight: 900,
                lineHeight: 1.05,
                letterSpacing: -size * 0.02,
                color: text,
                opacity: Math.min(1, progress * 1.5),
                transform: `translateY(${(1 - progress) * size * 0.9}px) scale(${0.6 + progress * 0.4}) rotate(${(1 - progress) * (index % 2 ? 6 : -6)}deg)`,
                textShadow: `0 ${unit * 0.6}px ${unit * 2.5}px rgba(0,0,0,0.45)`,
              }}
            >
              {isLast && (
                <span style={{ position: "absolute", left: -size * 0.08, right: -size * 0.08, bottom: size * 0.08, height: size * 0.34, background: accent, transformOrigin: "left", transform: `scaleX(${bar})`, zIndex: -1, borderRadius: size * 0.06 }} />
              )}
              {word}
            </span>
          );
        })}
      </div>

      {subtitle.trim() && (
        <div
          style={{
            marginTop: unit * 5,
            fontSize: fitSize(subtitle, width, unit * 4.4, 0.8),
            fontWeight: 600,
            letterSpacing: unit * 0.5,
            textTransform: "uppercase",
            color: text,
            opacity: sub * 0.9,
            transform: `translateY(${(1 - sub) * unit * 6}px)`,
            textAlign: "center",
          }}
        >
          {subtitle}
        </div>
      )}
      <div style={{ marginTop: unit * 3, width: unit * 3, height: unit * 3, borderRadius: "50%", background: accent, transform: `scale(${accentPop})`, boxShadow: `0 0 ${unit * 4 * accentPop}px ${accent}` }} />
    </AbsoluteFill>
  );
}

// ---------- 2) Top ro'yxat ----------
function TopList({ title, items, accent, text }: Motion2dProps) {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const unit = Math.min(width, height) / 100;
  const portrait = height > width;
  const list = items.filter((item) => item.trim()).slice(0, MAX_ITEMS.list);
  const head = usePop(BEAT.hit, 12);
  const titleSize = fitSize(title, width, unit * (portrait ? 10 : 8));
  const itemSize = unit * (portrait ? 5.6 : 4.6);
  const highlight = interpolate(frame, [BEAT.pop, BEAT.pop + 10], [0, 1], clamp);

  return (
    <AbsoluteFill style={{ fontFamily: FONT, padding: `${unit * (portrait ? 16 : 8)}px ${unit * 8}px`, justifyContent: "center", gap: unit * (portrait ? 6 : 4) }}>
      <div style={{ fontSize: titleSize, fontWeight: 900, color: text, lineHeight: 1.05, opacity: head, transform: `scale(${0.7 + head * 0.3})`, transformOrigin: "left center" }}>
        {title}
        <div style={{ marginTop: unit * 1.5, height: unit * 0.8, width: `${interpolate(frame, [BEAT.hit, BEAT.hit + 20], [0, 40], clamp)}%`, background: accent, borderRadius: unit }} />
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: unit * (portrait ? 3 : 2) }}>
        {list.map((item, index) => {
          const start = BEAT.whoosh + index * 12;
          const progress = spring({ frame: frame - start, fps, config: { damping: 14, stiffness: 160 } });
          const active = index === 0 ? highlight : 0;
          const row: CSSProperties = {
            display: "flex",
            alignItems: "center",
            gap: unit * 3,
            padding: `${unit * 1.6}px ${unit * 2.4}px`,
            borderRadius: unit * 2,
            background: `rgba(255,255,255,${0.06 + active * 0.08})`,
            border: `${unit * 0.25}px solid ${active ? accent : "rgba(255,255,255,0.12)"}`,
            opacity: progress,
            transform: `translateX(${(1 - progress) * -width * 0.6}px)`,
            boxShadow: active ? `0 0 ${unit * 4}px ${accent}` : "none",
          };
          return (
            <div key={`${item}-${index}`} style={row}>
              <div style={{ flex: "none", width: itemSize * 1.6, height: itemSize * 1.6, borderRadius: "50%", background: accent, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: itemSize, fontWeight: 900 }}>
                {index + 1}
              </div>
              <div style={{ fontSize: itemSize, fontWeight: 700, color: text, lineHeight: 1.15 }}>{item}</div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
}

// ---------- 3) Raqamlar (hisoblagich) ----------
function Stats({ title, items, accent, text }: Motion2dProps) {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const unit = Math.min(width, height) / 100;
  const portrait = height > width;
  const stats = items.filter((item) => item.trim()).slice(0, MAX_ITEMS.stats).map(parseStat);
  const head = usePop(BEAT.hit, 12);
  const ringSize = unit * (portrait ? 30 : stats.length > 2 ? 26 : 30);
  const stroke = ringSize * 0.07;
  const radius = ringSize / 2 - stroke;
  const circumference = Math.PI * 2 * radius;

  return (
    <AbsoluteFill style={{ fontFamily: FONT, alignItems: "center", justifyContent: "center", gap: unit * (portrait ? 6 : 4), padding: unit * 6 }}>
      <div style={{ fontSize: fitSize(title, width, unit * (portrait ? 9 : 7)), fontWeight: 900, color: text, textAlign: "center", lineHeight: 1.05, opacity: head, transform: `scale(${0.7 + head * 0.3})` }}>{title}</div>
      <div style={{ display: "flex", flexDirection: portrait ? "column" : "row", gap: unit * (portrait ? 4 : 6), alignItems: "center" }}>
        {stats.map((stat, index) => {
          const start = BEAT.whoosh + index * 10;
          const progress = interpolate(frame, [start, start + 50], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
          const appear = interpolate(frame, [start, start + 10], [0, 1], clamp);
          const shown = (stat.value * progress).toFixed(stat.decimals);
          const pulse = 1 + 0.06 * Math.max(0, 1 - Math.abs(frame - BEAT.pop) / 6);
          return (
            <div key={index} style={{ display: "flex", flexDirection: portrait ? "row" : "column", alignItems: "center", gap: unit * 3, opacity: appear, transform: `scale(${(0.8 + appear * 0.2) * pulse})` }}>
              <div style={{ position: "relative", width: ringSize, height: ringSize, flex: "none" }}>
                <svg width={ringSize} height={ringSize} style={{ position: "absolute", inset: 0, transform: "rotate(-90deg)" }}>
                  <circle cx={ringSize / 2} cy={ringSize / 2} r={radius} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth={stroke} />
                  <circle cx={ringSize / 2} cy={ringSize / 2} r={radius} fill="none" stroke={accent} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - progress * 0.85)} />
                </svg>
                <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: text, fontWeight: 900, fontSize: ringSize * (shown.length + stat.prefix.length + stat.suffix.length > 5 ? 0.2 : 0.26) }}>
                  {stat.prefix}
                  {shown}
                  {stat.suffix}
                </div>
              </div>
              {stat.label && <div style={{ color: text, opacity: 0.85, fontSize: unit * (portrait ? 5 : 3.6), fontWeight: 700, maxWidth: portrait ? width * 0.45 : ringSize * 1.3, textAlign: portrait ? "left" : "center", lineHeight: 1.15 }}>{stat.label}</div>}
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
}

/** Asosiy kompozitsiya: fon + tanlangan shablon + yakuniy so'nish. */
export function Editora2D(props: Motion2dProps) {
  const outro = useOutro();
  return (
    <AbsoluteFill style={{ backgroundColor: props.background }}>
      <AbsoluteFill style={{ transform: `scale(${outro.scale})` }}>
        <Background accent={props.accent} background={props.background} />
        {props.template === "kinetic" && <KineticTitle {...props} />}
        {props.template === "list" && <TopList {...props} />}
        {props.template === "stats" && <Stats {...props} />}
      </AbsoluteFill>
      <AbsoluteFill style={{ backgroundColor: "#000", opacity: outro.black }} />
    </AbsoluteFill>
  );
}
