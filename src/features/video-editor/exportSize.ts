import type { Ratio, Resolution } from "./types";

const SHORT_SIDE: Record<Resolution, number> = { "720p": 720, "1080p": 1080, "2160p": 2160 };

/** Chiqish o'lchamini hisoblaydi: 1080p + 9:16 → 1080×1920. */
export function outputSize(resolution: Resolution, ratio: Ratio): { width: number; height: number } {
  const short = SHORT_SIDE[resolution];
  if (ratio === "1:1") return { width: short, height: short };
  const long = Math.round((short * 16) / 9);
  return ratio === "16:9" ? { width: long, height: short } : { width: short, height: long };
}
