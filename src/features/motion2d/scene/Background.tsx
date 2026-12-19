import { AbsoluteFill, interpolate, random, useCurrentFrame, useVideoConfig } from "remotion";
import { BEAT } from "./types";

/** Harakatlanuvchi fon: yumshoq rangli dog'lar, nuqtali to'r, zarba paytida chaqnash, to'lqin halqasi va uchqunlar. */
export function Background({ accent, background }: { accent: string; background: string }) {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const unit = Math.min(width, height) / 100;
  const drift = (speed: number, phase: number) => Math.sin(frame / speed + phase);

  const flash = interpolate(frame, [BEAT.hit, BEAT.hit + 2, BEAT.hit + 14], [0, 0.55, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const ring = interpolate(frame, [BEAT.hit, BEAT.hit + 28], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const ringOpacity = frame < BEAT.hit ? 0 : 1 - ring;
  const build = interpolate(frame, [0, BEAT.hit], [0.25, 1], { extrapolateRight: "clamp" });

  return (
    <AbsoluteFill style={{ backgroundColor: background, overflow: "hidden" }}>
      {/* Rangli dog'lar */}
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          style={{
            position: "absolute",
            width: unit * (90 + index * 25),
            height: unit * (90 + index * 25),
            left: width * (0.15 + index * 0.35) + drift(70 + index * 20, index) * unit * 12 - unit * 45,
            top: height * (0.2 + ((index * 0.3) % 0.7)) + drift(60 + index * 15, index * 2) * unit * 10 - unit * 45,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${accent} 0%, transparent 65%)`,
            opacity: (index === 1 ? 0.35 : 0.22) * build,
            filter: `blur(${unit * 6}px)`,
          }}
        />
      ))}

      {/* Nuqtali to'r (asta suriladi) */}
      <AbsoluteFill
        style={{
          backgroundImage: "radial-gradient(rgba(255,255,255,0.13) 1.2px, transparent 1.4px)",
          backgroundSize: `${unit * 5}px ${unit * 5}px`,
          backgroundPosition: `${frame * 0.4}px ${frame * 0.25}px`,
          opacity: 0.5 * build,
        }}
      />

      {/* Zarba: to'lqin halqasi */}
      <div
        style={{
          position: "absolute",
          left: width / 2,
          top: height / 2,
          width: unit * 30,
          height: unit * 30,
          marginLeft: -unit * 15,
          marginTop: -unit * 15,
          borderRadius: "50%",
          border: `${unit * 0.8}px solid ${accent}`,
          transform: `scale(${0.2 + ring * 5})`,
          opacity: ringOpacity * 0.8,
        }}
      />

      {/* Zarba: tarqaluvchi uchqunlar */}
      {Array.from({ length: 26 }, (_, index) => {
        const angle = random(`a${index}`) * Math.PI * 2;
        const speed = 0.4 + random(`s${index}`) * 0.6;
        const life = interpolate(frame, [BEAT.hit, BEAT.hit + 40], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
        const distance = Math.min(width, height) * 0.6 * speed * (1 - Math.pow(1 - life, 3));
        const size = unit * (0.5 + random(`z${index}`) * 1.1);
        return (
          <div
            key={index}
            style={{
              position: "absolute",
              left: width / 2 + Math.cos(angle) * distance - size / 2,
              top: height / 2 + Math.sin(angle) * distance - size / 2,
              width: size,
              height: size,
              borderRadius: "50%",
              background: index % 3 === 0 ? "#ffffff" : accent,
              opacity: frame < BEAT.hit ? 0 : (1 - life) * 0.9,
            }}
          />
        );
      })}

      {/* Chaqnash va chekkalarni qoraytirish */}
      <AbsoluteFill style={{ backgroundColor: "#ffffff", opacity: flash }} />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.55) 100%)" }} />
    </AbsoluteFill>
  );
}
