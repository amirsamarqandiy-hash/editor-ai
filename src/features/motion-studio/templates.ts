import type { TranslationKey } from "../../i18n/uz";
import type { AssetSlot, MotionColors, MotionSettings, TemplateId } from "./types";

export type MotionTemplate = {
  id: TemplateId;
  nameKey: TranslationKey;
  descKey: TranslationKey;
  /** Shu shablon qaysi rasmlardan foydalanadi. */
  slots: AssetSlot[];
  /** Shablon foydalanuvchi videosi ustiga effekt qo'yadi. */
  usesVideo?: boolean;
  /** Foydalanuvchi rasmining o'zi 3D harakatlanadi (bezaksiz). */
  usesImage?: boolean;
  headlineKey: TranslationKey;
  subtitleKey: TranslationKey;
  defaults: Pick<MotionSettings, "duration" | "ratio" | "camera" | "material">;
};

export const TEMPLATES: MotionTemplate[] = [
  {
    id: "story",
    nameKey: "motion.template.story",
    descKey: "motion.template.storyDesc",
    slots: ["product"],
    usesImage: true,
    headlineKey: "motion.sample.imageHeadline",
    subtitleKey: "motion.sample.imageSubtitle",
    defaults: { duration: 10, ratio: "9:16", camera: "static", material: "glossy" },
  },
  {
    id: "image-3d",
    nameKey: "motion.template.image",
    descKey: "motion.template.imageDesc",
    slots: ["product"],
    usesImage: true,
    headlineKey: "motion.sample.imageHeadline",
    subtitleKey: "motion.sample.imageSubtitle",
    defaults: { duration: 6, ratio: "16:9", camera: "tilt", material: "glossy" },
  },
  {
    id: "logo-reveal",
    nameKey: "motion.template.logo",
    descKey: "motion.template.logoDesc",
    slots: ["logo"],
    headlineKey: "motion.sample.logoHeadline",
    subtitleKey: "motion.sample.logoSubtitle",
    defaults: { duration: 5, ratio: "16:9", camera: "push", material: "glossy" },
  },
  {
    id: "product-spin",
    nameKey: "motion.template.product",
    descKey: "motion.template.productDesc",
    slots: ["product", "logo"],
    headlineKey: "motion.sample.productHeadline",
    subtitleKey: "motion.sample.productSubtitle",
    defaults: { duration: 8, ratio: "1:1", camera: "orbit", material: "glossy" },
  },
  {
    id: "text-promo",
    nameKey: "motion.template.text",
    descKey: "motion.template.textDesc",
    slots: ["logo"],
    headlineKey: "motion.sample.textHeadline",
    subtitleKey: "motion.sample.textSubtitle",
    defaults: { duration: 6, ratio: "9:16", camera: "static", material: "matte" },
  },
  {
    id: "video-fx",
    nameKey: "motion.template.video",
    descKey: "motion.template.videoDesc",
    slots: ["logo"],
    usesVideo: true,
    headlineKey: "motion.sample.videoHeadline",
    subtitleKey: "motion.sample.videoSubtitle",
    defaults: { duration: 6, ratio: "16:9", camera: "static", material: "glossy" },
  },
];

export function getTemplate(id: TemplateId): MotionTemplate {
  return TEMPLATES.find((template) => template.id === id) ?? TEMPLATES[0];
}

export type ColorPreset = { id: string; nameKey: TranslationKey; colors: MotionColors };

export const COLOR_PRESETS: ColorPreset[] = [
  { id: "cherry", nameKey: "motion.palette.cherry", colors: { background: "#0a0a0b", primary: "#c1121f", accent: "#ff6b76", text: "#ffffff" } },
  { id: "gold", nameKey: "motion.palette.gold", colors: { background: "#0d0b08", primary: "#c99a2e", accent: "#ffe08a", text: "#fff8e6" } },
  { id: "ocean", nameKey: "motion.palette.ocean", colors: { background: "#07111c", primary: "#1f6feb", accent: "#5ee1ff", text: "#ffffff" } },
  { id: "fresh", nameKey: "motion.palette.fresh", colors: { background: "#f4f1ea", primary: "#1f8a4c", accent: "#f2b134", text: "#15261b" } },
];

type Translate = (key: TranslationKey) => string;

export function initialSettings(t: Translate, id: TemplateId = "story"): MotionSettings {
  const template = getTemplate(id);
  return {
    template: id,
    headline: t(template.headlineKey),
    subtitle: t(template.subtitleKey),
    colors: COLOR_PRESETS[0].colors,
    ...template.defaults,
  };
}

/**
 * Shablonni almashtirish. Foydalanuvchi o'zi yozgan matn saqlanadi;
 * faqat avvalgi shablonning namuna matni yangi shablon namunasiga almashtiriladi. Ranglar saqlanadi.
 */
export function switchTemplate(current: MotionSettings, id: TemplateId, t: Translate): MotionSettings {
  const previous = getTemplate(current.template);
  const next = getTemplate(id);
  return {
    ...current,
    ...next.defaults,
    template: id,
    headline: current.headline === t(previous.headlineKey) ? t(next.headlineKey) : current.headline,
    subtitle: current.subtitle === t(previous.subtitleKey) ? t(next.subtitleKey) : current.subtitle,
  };
}
