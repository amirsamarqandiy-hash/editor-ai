import type { TranslationKey } from "../../../i18n/uz";
import { MIN_CLIP_DURATION, type Clip } from "../types.ts";

/*
 * Media vositalari (server/mediaToolsApi.ts): fayl shu kompyuterdagi serverga yuboriladi, natija qaytadi.
 * Natija timeline'ga faqat foydalanuvchi tugmani bosganda va bitta Undo qadami sifatida qo'llanadi.
 */

export type MediaToolName = "silence" | "scenes" | "stems" | "bgremove";
export type ToolStatus = Record<MediaToolName, boolean>;
export type ToolResult = { ranges?: number[][]; cuts?: number[]; files: File[] };

const HEADERS = { "x-editora": "1" };
const ERRORS: Record<string, TranslationKey> = {
  "tool-missing": "tools.errMissing",
  "model-missing": "tools.errMissing",
  "too-long": "tools.errTooLong",
  busy: "tools.errBusy",
  "no-audio": "tools.errNoAudio",
  timeout: "tools.errFailed",
};

export class MediaToolError extends Error {
  key: TranslationKey;
  constructor(key: TranslationKey) {
    super(key);
    this.key = key;
  }
}

const toError = (code: string | undefined) => new MediaToolError((code && ERRORS[code]) || "tools.errFailed");

export async function mediaToolsStatus(): Promise<ToolStatus | null> {
  try {
    const response = await fetch("/api/media-tools/status");
    return response.ok ? ((await response.json()) as { tools: ToolStatus }).tools : null;
  } catch {
    return null;
  }
}

const FILE_LABELS: Record<string, string> = { "vocals.wav": "vocals", "music.wav": "music", "video.mp4": "edit" };

/** Vositani ishga tushiradi va tugashini kutadi. `signal` bekor qilinsa, serverdagi ish ham to'xtatiladi. */
export async function runMediaTool(
  file: File,
  tool: MediaToolName,
  start: number,
  end: number,
  options: Record<string, string | number>,
  onProgress: (value: number) => void,
  signal: AbortSignal,
): Promise<ToolResult> {
  const ext = (/\.([a-z0-9]{2,5})$/i.exec(file.name)?.[1] ?? "mp4").toLowerCase();
  const query = new URLSearchParams({ tool, start: start.toFixed(3), end: end.toFixed(3), ext, ...Object.fromEntries(Object.entries(options).map(([key, value]) => [key, String(value)])) });
  const response = await fetch(`/api/media-tools/jobs?${query}`, { method: "POST", headers: HEADERS, body: file, signal });
  if (!response.ok) throw toError(((await response.json().catch(() => ({}))) as { error?: string }).error);
  const { id } = (await response.json()) as { id: string };
  const cancel = () => void fetch(`/api/media-tools/jobs/${id}`, { method: "DELETE", headers: HEADERS }).catch(() => undefined);
  signal.addEventListener("abort", cancel, { once: true });
  try {
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      if (signal.aborted) throw new DOMException("aborted", "AbortError");
      const data = (await (await fetch(`/api/media-tools/jobs/${id}`, { signal })).json()) as {
        state: string;
        progress: number;
        error?: string;
        result?: { ranges?: number[][]; cuts?: number[]; files?: string[] };
      };
      onProgress(data.progress);
      if (data.state === "error") throw toError(data.error);
      if (data.state !== "done") continue;
      const base = file.name.replace(/\.[^.]+$/, "");
      const files: File[] = [];
      for (const name of data.result?.files ?? []) {
        const blob = await (await fetch(`/api/media-tools/jobs/${id}/files/${name}`, { signal })).blob();
        const ext = name.slice(name.lastIndexOf("."));
        files.push(new File([blob], `${base}-${FILE_LABELS[name] ?? "out"}${ext}`, { type: blob.type }));
      }
      return { ranges: data.result?.ranges, cuts: data.result?.cuts, files };
    }
  } finally {
    signal.removeEventListener("abort", cancel);
    if (!signal.aborted) cancel(); // natija olindi: server vaqtinchalik fayllarni o'chiradi
  }
}

/** Qoldiriladigan bo'laklardan (manba vaqti) yangi kliplar: birinchisi eski id'ni oladi, o'tish oxirgisida qoladi. */
export function rangesToClips(clip: Clip, ranges: readonly number[][], newId: () => string): Clip[] {
  const parts = ranges
    .map(([a, b]) => [Math.max(clip.inPoint, a), Math.min(clip.outPoint, b)] as const)
    .filter(([a, b]) => b - a >= MIN_CLIP_DURATION);
  return parts.map(([a, b], i) => {
    const next: Clip = { ...clip, id: i === 0 ? clip.id : newId(), inPoint: a, outPoint: b };
    if (i < parts.length - 1) delete next.transition;
    return next;
  });
}

/** Sahna chegaralaridan bo'laklar: [in, c1], [c1, c2], ..., [cn, out]. */
export function cutsToRanges(clip: Clip, cuts: readonly number[]): number[][] {
  const points = [clip.inPoint, ...cuts.filter((cut) => cut > clip.inPoint + MIN_CLIP_DURATION && cut < clip.outPoint - MIN_CLIP_DURATION), clip.outPoint];
  const ranges: number[][] = [];
  for (let i = 0; i < points.length - 1; i++) if (points[i + 1] - points[i] >= MIN_CLIP_DURATION) ranges.push([points[i], points[i + 1]]);
  return ranges;
}

/** Klip manbasini yangi faylga almashtirish (yangi fayl klipning kesilgan qismidan iborat). */
export function clipWithMedia(clip: Clip, mediaId: string, duration: number): Clip {
  return { ...clip, mediaId, inPoint: 0, outPoint: Math.min(duration, clip.outPoint - clip.inPoint) };
}
