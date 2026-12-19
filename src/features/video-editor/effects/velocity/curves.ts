/*
 * Tezlik egri chiziqlari (speed curve): har bir nuqta — [klip vaqtining ulushi 0..1, tezlik ko'paytmasi].
 * 1 = oddiy tezlik, 0.5 = ikki barobar sekin, 3 = uch barobar tez. Grafikda tezlik logarifmik o'qda (0.1x … 10x).
 * Bu ma'lumot 2-bosqichda kliplarni haqiqatan qayta vaqtlashda ham ishlatiladi.
 */

export type CurvePoint = readonly [t: number, speed: number];

export const SPEED_MIN = 0.1;
export const SPEED_MAX = 10;

export const SPEED_CURVES: Record<number, readonly CurvePoint[]> = {
  // 001 Speed Ramp: oddiy → keskin tezlashish → sekin harakat → oddiy
  1: [[0, 1], [0.25, 1], [0.42, 5], [0.6, 0.3], [0.8, 1], [1, 1]],
  // 002 Slow Motion: butun klip sekin
  2: [[0, 0.4], [0.5, 0.4], [1, 0.4]],
  // 003 Fast Motion: butun klip tez
  3: [[0, 3], [0.5, 3], [1, 3]],
  // 004 Smooth Speed Transition: oddiydan tezga silliq o'tish
  4: [[0, 1], [0.3, 1], [0.7, 3], [1, 3]],
};

/** Tezlikni grafik balandligiga (0 — tepa, 1 — past) aylantiradi: logarifmik o'q, 1x o'rtada. */
export function speedToY(speed: number): number {
  const clamped = Math.min(SPEED_MAX, Math.max(SPEED_MIN, speed));
  return 0.5 - Math.log10(clamped) / 2;
}

/** Nuqtalardan silliq SVG yo'li (Catmull-Rom → kubik Bezye), koordinatalar 0..w, 0..h. */
export function curvePath(points: readonly CurvePoint[], w: number, h: number, pad = 0): string {
  const xy = points.map(([t, speed]) => [pad + t * (w - pad * 2), pad + speedToY(speed) * (h - pad * 2)] as const);
  if (xy.length < 2) return "";
  let d = `M${xy[0][0].toFixed(1)},${xy[0][1].toFixed(1)}`;
  for (let i = 0; i < xy.length - 1; i++) {
    const p0 = xy[Math.max(0, i - 1)];
    const p1 = xy[i];
    const p2 = xy[i + 1];
    const p3 = xy[Math.min(xy.length - 1, i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}
