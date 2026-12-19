import type { Ratio } from "../types";

/*
 * Subtitr joyi: video kadrga "sig'dirilganda" (contain) qora chiziqlar qoladi, subtitr esa shu chiziqlarga tushmasligi
 * kerak. Shuning uchun uning pastki cheti kadrning emas, RASMNING ichiga qo'yiladi.
 * Natija: kadr balandligining ulushi (0 yuqori, 1 pastki chet).
 */
const aspectOf = (ratio: Ratio) => {
  const [w, h] = ratio.split(":").map(Number);
  return w / h;
};

export function subtitleAnchor(ratio: Ratio, sourceWidth?: number, sourceHeight?: number): number {
  const canvas = aspectOf(ratio);
  const source = sourceWidth && sourceHeight ? sourceWidth / sourceHeight : canvas;
  // Rasmning kadrdagi balandligi (kadr balandligiga nisbatan)
  const picture = source > canvas ? canvas / source : 1;
  const bottomEdge = (1 + picture) / 2;
  return Math.min(0.95, bottomEdge - 0.06 * picture);
}
