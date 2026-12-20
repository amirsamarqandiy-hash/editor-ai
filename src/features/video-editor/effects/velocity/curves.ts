/*
 * Tezlik egri chiziqlari (speed curve): har bir nuqta — [klipning timeline'dagi vaqt ulushi 0..1, tezlik ko'paytmasi].
 * 1 = oddiy tezlik, 0.5 = ikki barobar sekin, 3 = uch barobar tez. Grafikda tezlik logarifmik o'qda (0.1x … 10x).
 * Grafik ham, ijro ham, eksport ham BIR xil speedAt() funksiyasidan foydalanadi — ko'rinish va natija mos.
 */

export type CurvePoint = readonly [t: number, speed: number];

export const SPEED_MIN = 0.1;
export const SPEED_MAX = 10;

export const SPEED_CURVES: Record<number, readonly CurvePoint[]> = {
  // 001 Speed Ramp: oddiy → keskin tezlashish → sekin harakat → oddiy
  1: [[0, 1], [0.25, 1], [0.42, 5], [0.6, 0.3], [0.8, 1], [1, 1]],
  // 002 Slow Motion: butun klip sekin
  2: [[0, 0.4], [1, 0.4]],
  // 003 Fast Motion: butun klip tez
  3: [[0, 3], [1, 3]],
  // 004 Smooth Speed Transition: oddiydan tezga silliq o'tish
  4: [[0, 1], [0.3, 1], [0.7, 3], [1, 3]],
};

const clampSpeed = (speed: number) => Math.min(SPEED_MAX, Math.max(SPEED_MIN, speed));

/** u (0..1) nuqtadagi tezlik: qo'shni nuqtalar orasida logarifmik shkalada silliq (smoothstep) o'tish. */
export function speedAt(points: readonly CurvePoint[], u: number): number {
  if (points.length === 0) return 1;
  if (u <= points[0][0]) return clampSpeed(points[0][1]);
  for (let i = 0; i < points.length - 1; i++) {
    const [t0, s0] = points[i];
    const [t1, s1] = points[i + 1];
    if (u <= t1) {
      const x = t1 > t0 ? (u - t0) / (t1 - t0) : 1;
      const e = x * x * (3 - 2 * x);
      return clampSpeed(10 ** (Math.log10(clampSpeed(s0)) * (1 - e) + Math.log10(clampSpeed(s1)) * e));
    }
  }
  return clampSpeed(points[points.length - 1][1]);
}

/** Tezlikni grafik balandligiga (0 — tepa, 1 — past) aylantiradi: logarifmik o'q, 1x o'rtada. */
export function speedToY(speed: number): number {
  return 0.5 - Math.log10(clampSpeed(speed)) / 2;
}

/** Egri chiziqning SVG yo'li — speedAt() dan namunalar olib chiziladi (ijrodagi tezlik bilan aynan bir xil). */
export function curvePath(points: readonly CurvePoint[], w: number, h: number, pad = 0): string {
  if (points.length === 0) return "";
  const samples = 64;
  let d = "";
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const x = pad + u * (w - pad * 2);
    const y = pad + speedToY(speedAt(points, u)) * (h - pad * 2);
    d += `${i === 0 ? "M" : " L"}${x.toFixed(1)},${y.toFixed(1)}`;
  }
  return d;
}
