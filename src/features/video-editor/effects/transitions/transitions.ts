/*
 * O'tishlar (201–205): ikki video klip tutashgan joyda.
 * O'tish birinchi klipga yoziladi (uning OXIRIDAGI o'tish). Timeline uzunligi o'zgarmaydi:
 * birinchi klipning oxirgi yarmida tasvir "chiqib ketadi" (out), ikkinchisining boshida "kirib keladi" (in).
 * Jonli ko'rinish (WebGL) va eksport (FFmpeg) shu fayldagi BIR xil vaqt oynalari va kuch formulasidan foydalanadi.
 */

export type TransitionSetting = { id: number; duration: number };

/** Klip ichidagi bitta o'tish oynasi: klip boshidan soniya; dir 1 — chiqish, -1 — kirish. */
export type TransitionPart = { id: number; start: number; len: number; dir: 1 | -1 };

export const TRANSITION_IDS = [201, 202, 203, 204, 205] as const;
export const TRANSITION_MIN = 0.2;
export const TRANSITION_MAX = 1.5;
export const TRANSITION_DEFAULT = 0.6;

/** Har tomonga o'tish uzunligining yarmi, lekin klipning 45% idan oshmaydi (qisqa kliplar uchun). */
function half(setting: TransitionSetting, before: number, after: number): number {
  return Math.max(0, Math.min(setting.duration / 2, before * 0.45, after * 0.45));
}

/**
 * `index`-klip ichidagi o'tish oynalari.
 * durations — video kliplarning timeline'dagi uzunliklari, transitions — har klipning oxiridagi o'tish.
 */
export function transitionParts(durations: readonly number[], transitions: readonly (TransitionSetting | undefined)[], index: number): TransitionPart[] {
  const parts: TransitionPart[] = [];
  const own = transitions[index];
  const previous = index > 0 ? transitions[index - 1] : undefined;
  if (previous && TRANSITION_IDS.includes(previous.id as 201)) {
    const h = half(previous, durations[index - 1], durations[index]);
    if (h > 0.01) parts.push({ id: previous.id, start: 0, len: h, dir: -1 });
  }
  if (own && index < durations.length - 1 && TRANSITION_IDS.includes(own.id as 201)) {
    const h = half(own, durations[index], durations[index + 1]);
    if (h > 0.01) parts.push({ id: own.id, start: durations[index] - h, len: h, dir: 1 });
  }
  return parts;
}

/** O'tish kuchi 0..1: oyna tashqarisida 0; chiqishda 0→1, kirishda 1→0; silliq (smoothstep). */
export function transitionStrength(part: TransitionPart, t: number): number {
  if (t < part.start || t > part.start + part.len) return 0;
  const x = Math.min(1, Math.max(0, (t - part.start) / part.len));
  const p = part.dir === 1 ? x : 1 - x;
  return p * p * (3 - 2 * p);
}

/** Saqlangan yoki tarmoqdan kelgan o'tishni tekshiradi. */
export function parseTransition(value: unknown): TransitionSetting | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as { id?: unknown; duration?: unknown };
  if (typeof raw.id !== "number" || !TRANSITION_IDS.includes(raw.id as 201)) return null;
  if (typeof raw.duration !== "number" || !Number.isFinite(raw.duration)) return null;
  return { id: raw.id, duration: Math.min(TRANSITION_MAX, Math.max(TRANSITION_MIN, raw.duration)) };
}
