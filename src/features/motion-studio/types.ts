/*
 * 3D Motion Studio ma'lumot turlari.
 * Bu bosqichda (4) faqat interfeys va brauzerdagi taxminiy ko'rinish bor.
 * Haqiqiy Blender render: sinov — 5-bosqich, ilovaga ulanish — 9-bosqich.
 */

export type TemplateId = "logo-reveal" | "product-spin" | "text-promo" | "video-fx";

export type MotionRatio = "16:9" | "9:16" | "1:1";
export const MOTION_RATIOS: MotionRatio[] = ["16:9", "9:16", "1:1"];

export type Material = "matte" | "glossy" | "metal";
export const MATERIALS: Material[] = ["matte", "glossy", "metal"];

export type CameraMove = "static" | "push" | "orbit";
export const CAMERA_MOVES: CameraMove[] = ["static", "push", "orbit"];

export type RenderResolution = "360p" | "720p" | "1080p" | "2160p";
export const RENDER_RESOLUTIONS: RenderResolution[] = ["360p", "720p", "1080p", "2160p"];

export const RENDER_FPS = [24, 30, 60] as const;
export type RenderFps = (typeof RENDER_FPS)[number];

/** draft — tez (Blender Eevee), final — sifatli, lekin juda sekin (Blender Cycles). */
export type RenderQuality = "draft" | "final";

export type MotionColors = {
  background: string;
  primary: string;
  accent: string;
  text: string;
};

export type MotionSettings = {
  template: TemplateId;
  headline: string;
  subtitle: string;
  colors: MotionColors;
  material: Material;
  camera: CameraMove;
  /** Soniyalarda. */
  duration: number;
  ratio: MotionRatio;
};

export type RenderSettings = {
  resolution: RenderResolution;
  fps: RenderFps;
  quality: RenderQuality;
};

/** Foydalanuvchi yuklagan rasm (logo yoki mahsulot surati). Faqat shu brauzerda. */
export type ImageAsset = {
  name: string;
  size: number;
  url: string;
  width: number;
  height: number;
  image: HTMLImageElement;
};

export type AssetSlot = "logo" | "product";

/** "Videoga effekt" shabloni uchun foydalanuvchi videosi. Faqat shu brauzerda ochiladi; render paytida lokal serverga beriladi. */
export type VideoAsset = {
  file: File;
  name: string;
  size: number;
  url: string;
  width: number;
  height: number;
  /** Soniyalarda. */
  duration: number;
  video: HTMLVideoElement;
};

export const DURATION_MIN = 3;
export const DURATION_MAX = 15;
