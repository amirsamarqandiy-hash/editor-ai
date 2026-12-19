/*
 * EDITORA Effects Library — effektlar katalogi (yagona manba).
 *
 * Qoidalar:
 *  - Har bir effektning ID raqami DOIMIY. Yangi effekt yangi raqam oladi, eskisi hech qachon o'zgarmaydi.
 *  - Raqam kategoriyani bildiradi: 001–099 tezlik, 101–199 vizual, 201–299 o'tishlar, 301–399 rang, 401–499 matn.
 *  - Bu fayl brauzerda ham, serverda ham (eksport tekshiruvi) ishlatiladi: faqat oddiy TS, brauzer API'si yo'q.
 *
 * Yangi effekt qo'shish: shu ro'yxatga yozuv + shaders.ts da shader + server/effectsFfmpeg.ts da FFmpeg filtri.
 */

export type EffectCategory = "velocity" | "visual" | "transition" | "color" | "text";
/** Effekt qaysi dvigatelda chiziladi. preview — jonli ko'rinish, render — yakuniy video. */
export type RenderEngine = "webgl+ffmpeg" | "timeline" | "ffmpeg-xfade" | "css+ass" | "blender";
/** ready — to'liq ishlaydi; planned — katalogda bor, keyingi bosqichda qo'shiladi. */
export type EffectStatus = "ready" | "planned";

export type EffectParam = {
  key: string;
  label: { uz: string; en: string };
  min: number;
  max: number;
  step: number;
  default: number;
};

export type EffectDef = {
  id: number;
  name: string;
  category: EffectCategory;
  description: { uz: string; en: string };
  engine: RenderEngine;
  status: EffectStatus;
  params: EffectParam[];
  /** Qaysi formatlarda ishlaydi (hozircha hammasi video uchun). */
  formats: Array<"video">;
};

export const CATEGORIES: Array<{ id: EffectCategory; code: string; name: { uz: string; en: string } }> = [
  { id: "velocity", code: "01", name: { uz: "Tezlik effektlari", en: "Velocity Effects" } },
  { id: "visual", code: "02", name: { uz: "Vizual effektlar", en: "Visual Effects" } },
  { id: "transition", code: "03", name: { uz: "O'tishlar", en: "Transitions" } },
  { id: "color", code: "04", name: { uz: "Rang effektlari", en: "Color Effects" } },
  { id: "text", code: "05", name: { uz: "Matn animatsiyalari", en: "Text Animations" } },
];

const intensity = (value: number): EffectParam => ({ key: "intensity", label: { uz: "Kuchi", en: "Intensity" }, min: 0, max: 100, step: 1, default: value });
const speed = (value: number): EffectParam => ({ key: "speed", label: { uz: "Tezligi", en: "Speed" }, min: 1, max: 10, step: 1, default: value });

function def(id: number, name: string, category: EffectCategory, uz: string, en: string, engine: RenderEngine, status: EffectStatus, params: EffectParam[] = []): EffectDef {
  return { id, name, category, description: { uz, en }, engine, status, params, formats: ["video"] };
}

export const EFFECTS: readonly EffectDef[] = [
  // 01 — Tezlik
  def(1, "Speed Ramp", "velocity", "Tezlik silliq oshib-kamayadi", "Speed smoothly ramps up and down", "timeline", "planned"),
  def(2, "Slow Motion", "velocity", "Sekinlashtirilgan harakat", "Slowed-down motion", "timeline", "planned"),
  def(3, "Fast Motion", "velocity", "Tezlashtirilgan harakat", "Sped-up motion", "timeline", "planned"),
  def(4, "Smooth Speed Transition", "velocity", "Tezliklar orasida silliq o'tish", "Smooth change between speeds", "timeline", "planned"),

  // 02 — Vizual
  def(101, "Glitch", "visual", "Raqamli buzilish: kadr bo'laklari siljiydi, ranglar ajraladi", "Digital breakup: slices shift, colors split", "webgl+ffmpeg", "ready", [intensity(60), speed(4)]),
  def(102, "RGB Split", "visual", "Qizil va ko'k kanallar ikki tomonga ajraladi", "Red and blue channels split apart", "webgl+ffmpeg", "ready", [intensity(40)]),
  def(103, "Blur", "visual", "Tasvir xiralashadi", "The image gets blurry", "webgl+ffmpeg", "ready", [intensity(35)]),
  def(104, "Shake", "visual", "Kamera silkinishi", "Camera shake", "webgl+ffmpeg", "ready", [intensity(40), speed(5)]),
  def(105, "VHS", "visual", "Eski videokasseta: siljigan rang, shovqin, chiziqlar", "Old tape look: chroma bleed, noise, scanlines", "webgl+ffmpeg", "ready", [intensity(60)]),
  def(106, "Film Grain", "visual", "Kino plyonkasidagi donadorlik", "Film-like grain", "webgl+ffmpeg", "ready", [intensity(40)]),

  // 03 — O'tishlar
  def(201, "Zoom Transition", "transition", "Kattalashib keyingi sahnaga o'tadi", "Zooms into the next shot", "ffmpeg-xfade", "planned"),
  def(202, "Flash", "transition", "Oq chaqnash bilan o'tish", "White flash cut", "ffmpeg-xfade", "planned"),
  def(203, "Spin", "transition", "Aylanib o'tish", "Spinning transition", "ffmpeg-xfade", "planned"),
  def(204, "Swipe", "transition", "Surilib o'tish", "Swipe to the next shot", "ffmpeg-xfade", "planned"),
  def(205, "Light Leak", "transition", "Yorug'lik dog'i bilan o'tish", "Light leak transition", "ffmpeg-xfade", "planned"),

  // 04 — Rang
  def(301, "Cinematic", "color", "Kino uslubidagi rang: kontrast, sovuq soyalar, iliq yorug'lik, qorong'i chekkalar", "Film grade: contrast, cool shadows, warm highlights, vignette", "webgl+ffmpeg", "ready", [
    intensity(70),
    { key: "vignette", label: { uz: "Chekka qorong'iligi", en: "Vignette" }, min: 0, max: 100, step: 1, default: 50 },
  ]),
  def(302, "Teal & Orange", "color", "Soyalar moviy, teri va yorug'lik to'q sariq", "Teal shadows, orange skin and highlights", "webgl+ffmpeg", "ready", [intensity(60)]),
  def(303, "Vintage", "color", "Eski surat ranglari", "Faded vintage colors", "webgl+ffmpeg", "planned"),
  def(304, "Black & White", "color", "Oq-qora tasvir", "Black and white", "webgl+ffmpeg", "ready", [
    { key: "contrast", label: { uz: "Kontrast", en: "Contrast" }, min: 0, max: 100, step: 1, default: 55 },
  ]),
  def(305, "HDR Style", "color", "Yorqin, aniq, to'yingan ranglar", "Punchy, detailed HDR-like look", "webgl+ffmpeg", "planned"),

  // 05 — Matn
  def(401, "Kinetic Typography", "text", "So'zlar harakat bilan chiqadi", "Words animate in with motion", "css+ass", "planned"),
  def(402, "Typewriter", "text", "Harflar birin-ketin yoziladi", "Letters type out one by one", "css+ass", "planned"),
  def(403, "Pop-up", "text", "Matn sakrab chiqadi", "Text pops up", "css+ass", "planned"),
  def(404, "Fade In/Out", "text", "Matn asta paydo bo'ladi va yo'qoladi", "Text fades in and out", "css+ass", "planned"),
  def(405, "Animated Subtitles", "text", "Animatsion subtitr (Montaj → Subtitr → Animatsiya uslubi)", "Animated subtitles (Timeline → Subtitles → Style)", "css+ass", "planned"),
];

const BY_ID = new Map(EFFECTS.map((effect) => [effect.id, effect]));

export const getEffect = (id: number): EffectDef | undefined => BY_ID.get(id);

/** "101" ko'rinishi: 1 → "001". */
export const formatEffectId = (id: number) => String(id).padStart(3, "0");

export const defaultParams = (effect: EffectDef): Record<string, number> => Object.fromEntries(effect.params.map((param) => [param.key, param.default]));

/** Noma'lum kalitlarni tashlaydi, qiymatlarni chegaraga keltiradi, yetishmaganini standart bilan to'ldiradi. */
export function cleanParams(effect: EffectDef, raw: unknown): Record<string, number> {
  const source = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const result: Record<string, number> = {};
  for (const param of effect.params) {
    const value = source[param.key];
    result[param.key] = typeof value === "number" && Number.isFinite(value) ? Math.min(param.max, Math.max(param.min, value)) : param.default;
  }
  return result;
}

/** Bitta klipga (eksport/ko'rinish uchun) qo'llanadigan tayyor zanjir halqasi. */
export type ChainItem = { id: number; params: Record<string, number> };

export const MAX_CHAIN = 8;

/** Kichik kartochka namunasi uchun kuchaytirilgan parametrlar: effekt mayda plitkada ham aniq ko'rinsin. */
export function showcaseParams(effect: EffectDef): Record<string, number> {
  return Object.fromEntries(effect.params.map((param) => [param.key, param.key === "intensity" ? Math.min(param.max, Math.round(param.default * 1.5)) : param.default]));
}
