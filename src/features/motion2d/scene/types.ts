/*
 * 2D Motion Studio (Remotion) — shablonlar uchun umumiy turlar.
 * Bu fayl ham brauzerda (jonli ko'rish), ham serverdagi render to'plamida ishlatiladi: faqat oddiy TS, CSS/i18n yo'q.
 */
export type Template2d = "kinetic" | "list" | "stats";
export type Ratio2d = "9:16" | "16:9" | "1:1";

export type Motion2dProps = {
  template: Template2d;
  ratio: Ratio2d;
  title: string;
  subtitle: string;
  /** Ro'yxat bandlari yoki "120+ Mijozlar" kabi raqamlar. */
  items: string[];
  accent: string;
  background: string;
  text: string;
};

export const FPS = 30;
export const SECONDS = 8;
export const DURATION = FPS * SECONDS;

export const SIZES: Record<Ratio2d, { width: number; height: number }> = {
  "9:16": { width: 1080, height: 1920 },
  "16:9": { width: 1920, height: 1080 },
  "1:1": { width: 1080, height: 1080 },
};

/** Ovoz effektlari bilan bir joyda (server/soundtrack.ts: zarba 0.2·T, pop 0.5·T, yakun 0.9·T). */
export const BEAT = {
  hit: Math.round(DURATION * 0.2),
  whoosh: Math.round(DURATION * 0.24),
  pop: Math.round(DURATION * 0.5),
  outro: Math.round(DURATION * 0.9),
};

export const TEMPLATES_2D: Template2d[] = ["kinetic", "list", "stats"];
export const RATIOS_2D: Ratio2d[] = ["9:16", "16:9", "1:1"];
export const MAX_ITEMS: Record<Template2d, number> = { kinetic: 0, list: 5, stats: 3 };
export const FONT = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
