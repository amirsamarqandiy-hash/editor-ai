import { isObject, MIME, number } from "../../projects/validate";
import { COLOR_PRESETS, TEMPLATES } from "../templates";
import {
  CAMERA_MOVES,
  DURATION_MAX,
  DURATION_MIN,
  MATERIALS,
  MOTION_RATIOS,
  RENDER_FPS,
  RENDER_RESOLUTIONS,
  type AssetSlot,
  type ImageAsset,
  type MotionColors,
  type MotionSettings,
  type RenderSettings,
} from "../types";

/*
 * 3D Motion loyihasini saqlash va qayta o'qish uchun ma'lumot shakli.
 * Serverdan kelgan ma'lumot tekshiriladi; noto'g'ri maydonlar standart qiymat bilan almashtiriladi.
 */

export const MOTION_PROJECT_VERSION = 1;
export const ASSET_SLOTS: readonly AssetSlot[] = ["logo", "product"];

export type SavedAsset = { name: string; size: number; mime: string };

export type MotionProjectState = {
  settings: MotionSettings;
  renderSettings: RenderSettings;
};

export type MotionProjectData = MotionProjectState & {
  version: typeof MOTION_PROJECT_VERSION;
  assets: Partial<Record<AssetSlot, SavedAsset>>;
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const TEXT_LIMIT = 200;

export function assetMeta(assets: Partial<Record<AssetSlot, ImageAsset | undefined>>, mimes: Partial<Record<AssetSlot, string>>): MotionProjectData["assets"] {
  const result: MotionProjectData["assets"] = {};
  for (const slot of ASSET_SLOTS) {
    const asset = assets[slot];
    if (asset) result[slot] = { name: asset.name, size: asset.size, mime: mimes[slot] ?? "" };
  }
  return result;
}

export function buildMotionData(state: MotionProjectState, assets: MotionProjectData["assets"]): MotionProjectData {
  return { version: MOTION_PROJECT_VERSION, ...state, assets };
}

function parseColors(value: unknown, fallback: MotionColors): MotionColors {
  const raw = isObject(value) ? value : {};
  const pick = (key: keyof MotionColors) => (typeof raw[key] === "string" && HEX.test(raw[key]) ? (raw[key] as string) : fallback[key]);
  return { background: pick("background"), primary: pick("primary"), accent: pick("accent"), text: pick("text") };
}

/** Noto'g'ri yoki begona versiyadagi ma'lumot uchun `null`. */
export function parseMotionData(raw: unknown): (MotionProjectState & { assets: MotionProjectData["assets"] }) | null {
  if (!isObject(raw) || raw.version !== MOTION_PROJECT_VERSION || !isObject(raw.settings)) return null;
  const s = raw.settings;
  const template = TEMPLATES.find((item) => item.id === s.template);
  if (!template) return null;
  const text = (value: unknown, fallback: string) => (typeof value === "string" ? value.slice(0, TEXT_LIMIT) : fallback);
  const settings: MotionSettings = {
    template: template.id,
    headline: text(s.headline, ""),
    subtitle: text(s.subtitle, ""),
    colors: parseColors(s.colors, COLOR_PRESETS[0].colors),
    material: MATERIALS.find((value) => value === s.material) ?? template.defaults.material,
    camera: CAMERA_MOVES.find((value) => value === s.camera) ?? template.defaults.camera,
    duration: number(s.duration, DURATION_MIN, DURATION_MAX) ?? template.defaults.duration,
    ratio: MOTION_RATIOS.find((value) => value === s.ratio) ?? template.defaults.ratio,
  };

  const r = isObject(raw.renderSettings) ? raw.renderSettings : {};
  const renderSettings: RenderSettings = {
    resolution: RENDER_RESOLUTIONS.find((value) => value === r.resolution) ?? "1080p",
    fps: RENDER_FPS.find((value) => value === r.fps) ?? 30,
    quality: r.quality === "final" ? "final" : "draft",
  };

  const assets: MotionProjectData["assets"] = {};
  const savedAssets = isObject(raw.assets) ? raw.assets : {};
  for (const slot of ASSET_SLOTS) {
    const item = savedAssets[slot];
    if (!isObject(item) || typeof item.name !== "string" || item.name.length === 0 || item.name.length > 260) continue;
    assets[slot] = { name: item.name, size: number(item.size, 0, 2 ** 30) ?? 0, mime: typeof item.mime === "string" && MIME.test(item.mime) ? item.mime : "" };
  }
  return { settings, renderSettings, assets };
}
