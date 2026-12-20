/*
 * 405 Animated Subtitles — karaoke uslubi: gapirilayotgan so'z rang bilan yonadi va biroz kattalashadi.
 *
 * Whisper har bir gapning (qatorning) vaqtini beradi, har bir so'zniki emas. Shuning uchun so'zlar
 * vaqti qator ichida so'z uzunligiga qarab bo'linadi (taxminiy, lekin uzun so'z uzoqroq aytiladi).
 * Bitta qoida: brauzerdagi ko'rinish (karaokeState) va eksportdagi ASS (karaokeAss) bir xil hisoblanadi.
 * Brauzer API'si ishlatilmaydi: serverda ham, Node testlarida ham ishlaydi.
 */

/** 405 Animated Subtitles: matn yo'lagiga emas, subtitrlarga qo'llanadi. */
export const KARAOKE_EFFECT = 405;

export type KaraokeWord = { text: string; start: number; end: number };

/** Hozirgi so'z shu muddatda kattalashadi va kichrayadi (soniya). */
export const KARAOKE_GROW = 0.08;
export const KARAOKE_SCALE = 1.12;
/** Qator vaqtining shu ulushida oxirgi so'z ham yonib bo'ladi (oxirida biroz to'liq ko'rinib turadi). */
const SPOKEN_SHARE = 0.92;

/** Qatorni so'zlarga bo'lib, har biriga vaqt beradi (timeline soniyasida). */
export function karaokeWords(text: string, start: number, end: number): KaraokeWord[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  if (words.length === 0 || end <= start) return [];
  // Og'irlik: harflar soni + 2 (qisqa so'zlar ham ko'rinadigan vaqt oladi)
  const weights = words.map((word) => Array.from(word).length + 2);
  const sum = weights.reduce((a, b) => a + b, 0);
  const span = (end - start) * SPOKEN_SHARE;
  let at = start;
  return words.map((word, i) => {
    const length = (span * weights[i]) / sum;
    const item = { text: word, start: at, end: at + length };
    at += length;
    return item;
  });
}

export type KaraokeWordState = { text: string; on: boolean; scale: number };

/** Berilgan paytda har bir so'zning holati: yonganmi va kattaligi. */
export function karaokeState(words: readonly KaraokeWord[], t: number): KaraokeWordState[] {
  return words.map((word, i) => {
    const on = t >= word.start;
    // Hozirgi so'z: oxirgisi qator tugaguncha hozirgi bo'lib qoladi
    const until = i === words.length - 1 ? Infinity : word.end;
    let scale = 1;
    if (on && t < until + KARAOKE_GROW) {
      const grow = Math.min(1, (t - word.start) / KARAOKE_GROW);
      const shrink = t > until ? Math.min(1, (t - until) / KARAOKE_GROW) : 0;
      scale = 1 + (KARAOKE_SCALE - 1) * (grow - shrink);
    }
    return { text: word.text, on, scale };
  });
}

/** "#rrggbb" → ASS rangi "&H00BBGGRR&". */
const assColor = (hex: string) => `&H00${hex.slice(5, 7)}${hex.slice(3, 5)}${hex.slice(1, 3)}&`.toUpperCase();
const ms = (seconds: number) => Math.max(0, Math.round(seconds * 1000));
const growPct = Math.round(KARAOKE_SCALE * 100);

/**
 * ASS matni (qator boshidagi joylashuv tegidan keyin qo'yiladi): har so'z oq bo'lib turadi,
 * o'z vaqtida rangga kiradi va kattalashib-kichrayadi. Vaqtlar qator boshidan hisoblanadi.
 */
export function karaokeAss(words: readonly KaraokeWord[], lineStart: number, color: string): string {
  const fill = assColor(color);
  return words
    .map((word, i) => {
      const a = ms(word.start - lineStart);
      const text = word.text.replace(/[{}\\]/g, "");
      const grow = `\\t(${a},${a + ms(KARAOKE_GROW)},\\fscx${growPct}\\fscy${growPct})`;
      const shrink = i === words.length - 1 ? "" : (() => {
        const b = ms(word.end - lineStart);
        return `\\t(${b},${b + ms(KARAOKE_GROW)},\\fscx100\\fscy100)`;
      })();
      return `{\\1c&HFFFFFF&\\fscx100\\fscy100\\t(${a},${a + 1},\\1c${fill})${grow}${shrink}}${text}`;
    })
    .join(" ");
}
