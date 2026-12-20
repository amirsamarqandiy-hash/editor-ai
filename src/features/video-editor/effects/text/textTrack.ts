/*
 * Matn yo'lagi (Effects Engine 4-bosqich): 401 Kinetic Typography, 402 Typewriter, 403 Pop-up, 404 Fade In/Out.
 *
 * Bitta manba: brauzerdagi ko'rinish (textFrame) va eksportdagi ASS (textAssEvent) bir xil vaqt
 * qoidalaridan hisoblanadi — ko'rgan narsangiz tayyor videoda ham xuddi shunday chiqadi.
 * Brauzer API'si ishlatilmaydi: serverda ham, Node testlarida ham ishlaydi.
 *
 * Vaqt — timeline bo'yicha (soniya). y — matn markazining balandligi (kadr balandligining ulushi).
 * size — shrift balandligi, kadrning qisqa tomoniga nisbatan (subtitrlar bilan bir xil qoida).
 */

export const TEXT_ANIMATIONS = [401, 402, 403, 404] as const;
export type TextAnimation = (typeof TEXT_ANIMATIONS)[number];

export type TextItem = {
  id: string;
  text: string;
  start: number;
  end: number;
  animation: TextAnimation;
  y: number;
  size: number;
  color: string;
};

export const MAX_TEXTS = 50;
export const TEXT_MAX_LENGTH = 120;
export const TEXT_MAX_LINES = 3;
export const TEXT_MIN_DURATION = 0.3;
export const TEXT_MAX_SECONDS = 1800;
export const DEFAULT_TEXT_DURATION = 3;
export const TEXT_SIZE = { min: 0.04, max: 0.18, step: 0.01, default: 0.09 } as const;
export const TEXT_Y = { min: 0.08, max: 0.92, step: 0.01, default: 0.5 } as const;
export const TEXT_COLORS = ["#ffffff", "#ffd60a", "#ff2d55", "#34c759", "#22d3ee", "#a855f7"] as const;

/** Animatsiya vaqtlari (soniya). */
export const KINETIC_STAGGER = 0.12;
export const KINETIC_IN = 0.25;
export const POP_IN = 0.3;
const POP_PEAK = 0.6; // POP_IN ning shu ulushida 115% ga yetadi
const FADE_MAX = 0.4;
const TYPE_MAX_STEP = 0.07;

export const isTextAnimation = (value: unknown): value is TextAnimation => (TEXT_ANIMATIONS as readonly unknown[]).includes(value);

const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Boshqaruv belgilarini olib tashlaydi, uzunlik va qatorlar sonini cheklaydi. */
export function cleanText(value: string): string {
  const flat = Array.from(value.replace(/\r\n?/g, "\n"))
    .filter((ch) => ch === "\n" || ch.charCodeAt(0) >= 32)
    .join("");
  return flat.split("\n").slice(0, TEXT_MAX_LINES).join("\n").slice(0, TEXT_MAX_LENGTH);
}

/** Yangi matn elementi (standart ko'rinish bilan). */
export function newTextItem(id: string, text: string, start: number, animation: TextAnimation, end = start + DEFAULT_TEXT_DURATION): TextItem {
  return { id, text: cleanText(text), start: Math.max(0, start), end: Math.max(start + TEXT_MIN_DURATION, end), animation, y: TEXT_Y.default, size: TEXT_SIZE.default, color: TEXT_COLORS[0] };
}

/** Saqlangan yoki tarmoqdan kelgan elementni tekshiradi (noto'g'ri bo'lsa — null). */
export function parseTextItem(value: unknown): TextItem | null {
  if (typeof value !== "object" || value === null) return null;
  const item = value as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const start = num(item.start);
  const end = num(item.end);
  if (typeof item.id !== "string" || item.id.length === 0 || item.id.length > 64) return null;
  if (typeof item.text !== "string" || !isTextAnimation(item.animation)) return null;
  if (start === null || end === null || start < 0 || end > TEXT_MAX_SECONDS || end - start < TEXT_MIN_DURATION - 1e-6) return null;
  const text = cleanText(item.text);
  if (!text.trim()) return null;
  return {
    id: item.id,
    text,
    start,
    end,
    animation: item.animation,
    y: clamp(num(item.y) ?? TEXT_Y.default, TEXT_Y.min, TEXT_Y.max),
    size: clamp(num(item.size) ?? TEXT_SIZE.default, TEXT_SIZE.min, TEXT_SIZE.max),
    color: typeof item.color === "string" && HEX.test(item.color) ? item.color.toLowerCase() : TEXT_COLORS[0],
  };
}

export function parseTextItems(value: unknown): TextItem[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: TextItem[] = [];
  for (const raw of value.slice(0, MAX_TEXTS)) {
    const item = parseTextItem(raw);
    if (item && !seen.has(item.id)) {
      seen.add(item.id);
      result.push(item);
    }
  }
  return result;
}

// ---------- Vaqt qoidalari ----------
const duration = (item: TextItem) => item.end - item.start;
export const fadeLength = (item: TextItem) => Math.min(FADE_MAX, duration(item) / 3);
/** Typewriter: bir harf qadami — matn element vaqtining 60% ida to'liq yozilib bo'ladi. */
export const typeStep = (item: TextItem) => Math.min(TYPE_MAX_STEP, (duration(item) * 0.6) / Math.max(1, Array.from(item.text).length));

/** So'zlar va bo'shliqlar (bo'shliqlar o'z joyida qoladi). */
export function splitWords(text: string): Array<{ text: string; word: boolean }> {
  return text
    .split(/(\s+)/)
    .filter((part) => part.length > 0)
    .map((part) => ({ text: part, word: !/^\s+$/.test(part) }));
}

/** 403: 0 → 115% → 100% (ASS'dagi ikki \t bilan bir xil, chiziqli). */
export function popScale(local: number): number {
  const peak = POP_IN * POP_PEAK;
  if (local <= 0) return 0;
  if (local < peak) return (local / peak) * 1.15;
  if (local < POP_IN) return 1.15 - ((local - peak) / (POP_IN - peak)) * 0.15;
  return 1;
}

export type TextPart = { text: string; opacity: number; scale: number };
export type TextFrame = { opacity: number; scale: number; parts: TextPart[] };

/** Berilgan paytdagi ko'rinish (elementning vaqti bo'lmasa — null). */
export function textFrame(item: TextItem, t: number): TextFrame | null {
  if (t < item.start || t >= item.end || !item.text.trim()) return null;
  const local = t - item.start;
  switch (item.animation) {
    case 401: {
      let index = 0;
      const parts = splitWords(item.text).map((part) => {
        if (!part.word) return { text: part.text, opacity: 1, scale: 1 };
        const p = clamp((local - index * KINETIC_STAGGER) / KINETIC_IN, 0, 1);
        index += 1;
        return { text: part.text, opacity: p, scale: 0.6 + 0.4 * p };
      });
      return { opacity: 1, scale: 1, parts };
    }
    case 402: {
      const chars = Array.from(item.text);
      const visible = Math.min(chars.length, Math.floor(local / typeStep(item) + 1e-9) + 1);
      // Yozilmagan qism ko'rinmas holda joyida turadi: qator kengligi o'zgarmaydi (ASS'da ham shunday)
      return {
        opacity: 1,
        scale: 1,
        parts: [
          { text: chars.slice(0, visible).join(""), opacity: 1, scale: 1 },
          { text: chars.slice(visible).join(""), opacity: 0, scale: 1 },
        ].filter((part) => part.text.length > 0),
      };
    }
    case 403:
      return { opacity: 1, scale: popScale(local), parts: [{ text: item.text, opacity: 1, scale: 1 }] };
    case 404: {
      const fade = fadeLength(item);
      return { opacity: clamp(Math.min(local / fade, (duration(item) - local) / fade), 0, 1), scale: 1, parts: [{ text: item.text, opacity: 1, scale: 1 }] };
    }
  }
}

// ---------- Eksport (ASS) ----------
export function assTime(seconds: number): string {
  const cs = Math.round(seconds * 100);
  const h = Math.floor(cs / 360000);
  const m = Math.floor(cs / 6000) % 60;
  const s = Math.floor(cs / 100) % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
}

/** "#rrggbb" → ASS rangi "&H00BBGGRR&". */
export const assColor = (hex: string) => `&H00${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}&`.toUpperCase();

/** Matnni ASS uchun xavfsiz qiladi: boshqaruv belgilari olib tashlanadi, yangi qator — \N. */
const assText = (text: string) => text.replace(/[{}\\]/g, "").replace(/\n/g, "\\N");
const ms = (seconds: number) => Math.round(seconds * 1000);

/** Bitta matn elementi uchun ASS "Dialogue" qatori (Default uslubi bilan). */
export function textAssEvent(item: TextItem, width: number, height: number): string {
  const size = Math.round(item.size * Math.min(width, height));
  const base = `\\an5\\pos(${Math.round(width / 2)},${Math.round(item.y * height)})\\fs${size}\\b1\\1c${assColor(item.color)}\\3c&H000000&\\bord${Math.max(2, Math.round(size * 0.07))}\\shad${Math.max(1, Math.round(size * 0.04))}`;
  let body: string;
  switch (item.animation) {
    case 401: {
      let index = 0;
      body =
        `{${base}}` +
        splitWords(item.text)
          .map((part) => {
            if (!part.word) return assText(part.text);
            const from = ms(index * KINETIC_STAGGER);
            index += 1;
            return `{\\alpha&HFF&\\fscx60\\fscy60\\t(${from},${from + ms(KINETIC_IN)},\\alpha&H00&\\fscx100\\fscy100)}${assText(part.text)}`;
          })
          .join("");
      break;
    }
    case 402: {
      const step = typeStep(item);
      body =
        `{${base}}` +
        Array.from(item.text)
          .map((ch, i) => {
            const safe = assText(ch);
            if (i === 0 || ch === "\n" || !safe) return safe;
            const at = ms(i * step);
            return `{\\alpha&HFF&\\t(${at},${at + 1},\\alpha&H00&)}${safe}`;
          })
          .join("");
      break;
    }
    case 403: {
      const peak = ms(POP_IN * POP_PEAK);
      body = `{${base}\\fscx0\\fscy0\\t(0,${peak},\\fscx115\\fscy115)\\t(${peak},${ms(POP_IN)},\\fscx100\\fscy100)}${assText(item.text)}`;
      break;
    }
    case 404: {
      const fade = ms(fadeLength(item));
      body = `{${base}\\fad(${fade},${fade})}${assText(item.text)}`;
      break;
    }
  }
  // Layer 1: matnlar subtitrlardan yuqorida chiziladi
  return `Dialogue: 1,${assTime(item.start)},${assTime(item.end)},Default,,0,0,0,,${body}`;
}
