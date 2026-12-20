import { useId } from "react";
import { curvePath, speedToY, SPEED_CURVES, type CurvePoint } from "./curves";

type Props = {
  effectId: number;
  /** Sozlangan egri chiziq (berilmasa — effektning asl ko'rinishi). */
  points?: readonly CurvePoint[];
  /** true — katta grafik: o'q yozuvlari (10x, 1x, 0.1x) bilan. */
  detailed?: boolean;
  /** Chizma o'lchami (eni, bo'yi) — keng panel uchun, nuqtalar cho'zilmasligi uchun. */
  size?: readonly [number, number];
  className?: string;
};

const LOOP = "3s";

/**
 * Tezlik egri chizig'i: gorizontal — klip vaqti, vertikal — tezlik (logarifmik).
 * O'ynatish chizig'i 3 soniyada chapdan o'ngga yuradi (animatsion namuna).
 */
export function SpeedCurve({ effectId, points: custom, detailed = false, size, className }: Props) {
  const gradient = useId();
  const points = custom ?? SPEED_CURVES[effectId] ?? [];
  const w = size?.[0] ?? (detailed ? 480 : 100);
  const h = size?.[1] ?? (detailed ? 270 : 100);
  const pad = detailed ? 28 : 12;
  const y = (speed: number) => pad + speedToY(speed) * (h - pad * 2);
  const x = (t: number) => pad + t * (w - pad * 2);
  const path = curvePath(points, w, h, pad);
  const stroke = detailed ? 3 : 2.2;

  return (
    <svg className={className} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width={w} height={h} fill="#111" />
      {/* To'r: tezlik darajalari */}
      {[10, 3, 1, 0.3, 0.1].map((speed) => (
        <line key={speed} x1={pad} x2={w - pad} y1={y(speed)} y2={y(speed)} stroke={speed === 1 ? "#666" : "#2a2a2a"} strokeWidth={speed === 1 ? 1 : 0.8} strokeDasharray={speed === 1 ? "4 3" : undefined} />
      ))}
      {detailed &&
        [10, 1, 0.1].map((speed) => (
          <text key={speed} x={4} y={y(speed) + 4} fill="#888" fontSize="11">
            {speed}x
          </text>
        ))}
      {path && <path d={`${path} L${x(1)},${h - pad} L${x(0)},${h - pad} Z`} fill={`url(#${gradient})`} />}
      {path && <path d={path} fill="none" stroke="var(--accent)" strokeWidth={stroke} strokeLinecap="round" />}
      {points.map(([t, speed], index) => (
        <circle key={index} cx={x(t)} cy={y(speed)} r={detailed ? 5 : 3} fill="#fff" stroke="var(--accent)" strokeWidth={detailed ? 2 : 1.4} />
      ))}
      {/* O'ynatish chizig'i */}
      <line x1={pad} x2={pad} y1={pad / 2} y2={h - pad / 2} stroke="#fff" strokeWidth={detailed ? 1.5 : 1}>
        <animateTransform attributeName="transform" type="translate" from="0 0" to={`${w - pad * 2} 0`} dur={LOOP} repeatCount="indefinite" />
      </line>
    </svg>
  );
}
