import { SPEED_CURVES, SPEED_MAX, SPEED_MIN, speedAt, type CurvePoint } from "./curves.ts";

/*
 * Tezlik hisob-kitoblari (brauzer va server uchun umumiy, tashqi bog'liqliksiz).
 *
 * Egri chiziq klipning TIMELINE vaqti bo'yicha beriladi: u = t / D (D — klipning timeline'dagi uzunligi).
 * Manba videodagi joy: src(t) = D · F(u), bu yerda F(u) = ∫₀ᵘ s(x) dx.
 * Manba bo'lagi uzunligi L bo'lsa: L = D · F(1)  ⇒  D = L / F(1) (F(1) — o'rtacha tezlik).
 */

/** Klipdagi tezlik: qaysi effekt (001–004), uning sozlamalari va egri chiziq nuqtalari. */
export type SpeedSetting = { id: number; points: CurvePoint[] };

export const SPEED_EFFECT_IDS = [1, 2, 3, 4] as const;
export const MAX_SPEED_POINTS = 64;
const TABLE = 256;

type Profile = { table: Float64Array; mean: number };
const cache = new Map<string, Profile>();

function profile(points: readonly CurvePoint[]): Profile {
  const key = points.map(([t, s]) => `${t.toFixed(4)}:${s.toFixed(4)}`).join("|");
  const hit = cache.get(key);
  if (hit) return hit;
  const table = new Float64Array(TABLE + 1);
  // Doimiy tezlik: aniq qiymat (yaxlitlash xatosisiz, masalan 6 s / 0.4 = aynan 15 s)
  if (points.every(([, s]) => s === points[0][1])) {
    const s = speedAt(points, 0);
    for (let i = 0; i <= TABLE; i++) table[i] = (s * i) / TABLE;
    const exact = { table, mean: s };
    cache.set(key, exact);
    return exact;
  }
  let prev = speedAt(points, 0);
  for (let i = 1; i <= TABLE; i++) {
    const next = speedAt(points, i / TABLE);
    table[i] = table[i - 1] + ((prev + next) / 2) / TABLE;
    prev = next;
  }
  const result = { table, mean: table[TABLE] };
  if (cache.size > 200) cache.clear();
  cache.set(key, result);
  return result;
}

/** F(u) — jadvaldan chiziqli oraliq qiymat. */
function integral(p: Profile, u: number): number {
  const x = Math.min(1, Math.max(0, u)) * TABLE;
  const i = Math.min(TABLE - 1, Math.floor(x));
  return p.table[i] + (p.table[i + 1] - p.table[i]) * (x - i);
}

/** F⁻¹(v) — ikkilik qidiruv. */
function inverse(p: Profile, value: number): number {
  const v = Math.min(p.mean, Math.max(0, value));
  let lo = 0;
  let hi = TABLE;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (p.table[mid] <= v) lo = mid;
    else hi = mid;
  }
  const span = p.table[hi] - p.table[lo];
  return (lo + (span > 0 ? (v - p.table[lo]) / span : 0)) / TABLE;
}

/** O'rtacha tezlik (manba uzunligi / timeline uzunligi). Tezlik yo'q bo'lsa 1. */
export function meanSpeed(speed: SpeedSetting | undefined): number {
  return speed ? profile(speed.points).mean : 1;
}

/** Manba bo'lagi (soniya) timeline'da qancha joy egallaydi. */
export function outputLength(sourceLength: number, speed: SpeedSetting | undefined): number {
  return sourceLength / meanSpeed(speed);
}

/** Timeline'dagi joy (klip boshidan, soniya) → manba videodagi joy (in nuqtadan, soniya). */
export function sourceOffset(speed: SpeedSetting | undefined, outT: number, outLength: number): number {
  if (!speed || outLength <= 0) return outT;
  const p = profile(speed.points);
  return outLength * integral(p, outT / outLength);
}

/** Manba videodagi joy (in nuqtadan) → timeline'dagi joy (klip boshidan). */
export function outputOffset(speed: SpeedSetting | undefined, srcT: number, outLength: number): number {
  if (!speed || outLength <= 0) return srcT;
  const p = profile(speed.points);
  return outLength * inverse(p, srcT / outLength);
}

/** Timeline'dagi shu joyda ijro tezligi. */
export function rateAt(speed: SpeedSetting | undefined, outT: number, outLength: number): number {
  if (!speed || outLength <= 0) return 1;
  return speedAt(speed.points, outT / outLength);
}

/**
 * Effekt sozlamalaridan egri chiziq yasaydi.
 * 002/003: `speed` — doimiy tezlik. 001/004: `intensity` (%) — egri chiziq 1x atrofida qanchalik keskin.
 */
export function buildSpeed(id: number, params: Record<string, number>): SpeedSetting | null {
  const preset = SPEED_CURVES[id];
  if (!preset) return null;
  if (id === 2 || id === 3) {
    const value = Math.min(SPEED_MAX, Math.max(SPEED_MIN, params.speed ?? preset[0][1]));
    return { id, points: [[0, value], [1, value]] };
  }
  const k = (params.intensity ?? 100) / 100;
  return { id, points: preset.map(([t, s]) => [t, Math.min(SPEED_MAX, Math.max(SPEED_MIN, s ** k))] as const) };
}

/** Saqlangan yoki tarmoqdan kelgan tezlikni tekshiradi (noto'g'ri bo'lsa — null). */
export function parseSpeed(value: unknown): SpeedSetting | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as { id?: unknown; points?: unknown };
  if (typeof raw.id !== "number" || !SPEED_EFFECT_IDS.includes(raw.id as 1)) return null;
  if (!Array.isArray(raw.points) || raw.points.length < 2 || raw.points.length > MAX_SPEED_POINTS) return null;
  const points: CurvePoint[] = [];
  let last = -1;
  for (const item of raw.points) {
    if (!Array.isArray(item) || item.length !== 2) return null;
    const [t, s] = item;
    if (typeof t !== "number" || typeof s !== "number" || !Number.isFinite(t) || !Number.isFinite(s)) return null;
    if (t < 0 || t > 1 || t < last || s < SPEED_MIN - 1e-9 || s > SPEED_MAX + 1e-9) return null;
    last = t;
    points.push([t, s]);
  }
  if (points[0][0] !== 0 || points[points.length - 1][0] !== 1) return null;
  return { id: raw.id, points };
}

/** Egri chiziqning [a, b] (u ulushlarida) qismini alohida 0..1 egri chiziqqa aylantiradi (klip bo'linganda). */
function subCurve(speed: SpeedSetting, a: number, b: number): SpeedSetting {
  const inside = speed.points.filter(([t]) => t > a && t < b).map(([t]) => t);
  const ts = [a, ...inside, b];
  // Oraliqlarga qo'shimcha namunalar: silliq o'tishlar saqlansin
  const dense: number[] = [];
  for (let i = 0; i < ts.length - 1; i++) {
    for (let j = 0; j < 12; j++) dense.push(ts[i] + ((ts[i + 1] - ts[i]) * j) / 12);
  }
  dense.push(b);
  const step = Math.ceil(dense.length / MAX_SPEED_POINTS);
  const picked = dense.filter((_, index) => index % step === 0 || index === dense.length - 1);
  return { id: speed.id, points: picked.map((t) => [(t - a) / (b - a), speedAt(speed.points, t)] as const) };
}

/** Klipni manbadagi `srcAt` joyidan (in nuqtadan soniya) bo'lganda ikki bo'lakning tezliklari. */
export function splitSpeed(speed: SpeedSetting, sourceLength: number, srcAt: number): [SpeedSetting, SpeedSetting] {
  const total = outputLength(sourceLength, speed);
  const u = Math.min(0.999, Math.max(0.001, outputOffset(speed, srcAt, total) / total));
  return [subCurve(speed, 0, u), subCurve(speed, u, 1)];
}
