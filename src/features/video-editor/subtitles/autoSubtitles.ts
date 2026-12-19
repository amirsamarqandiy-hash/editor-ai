import type { TranslationKey } from "../../../i18n/uz";
import { layoutTrack } from "../timeline/timelineMath";
import type { MediaItem, SubtitleCue, TimelineTracks } from "../types";

/*
 * Avtomatik subtitr: har bir manba video bir marta tahlil qilinadi (Whisper, shu kompyuterda),
 * keyin topilgan gaplar timeline'dagi kesilgan kliplarga moslab joylanadi.
 */

const SAMPLE_RATE = 16000;
const MAX_FILE_BYTES = 150 * 1024 * 1024;
const MAX_SECONDS = 30 * 60;
const MAX_CUE_CHARS = 84;
export const AUTO_PREFIX = "auto-";

export class SubtitleError extends Error {
  key: TranslationKey;
  constructor(key: TranslationKey) {
    super(key);
    this.key = key;
  }
}

export type Segment = { start: number; end: number; text: string };
const HEADERS = { "x-editora": "1" };
/** Aniqroq model bo'lsa, o'shani ishlatamiz (kuchsiz kompyuterda sekinroq, lekin xato kamroq). */
const MODEL_ORDER = ["small", "base"];
export const pickModel = (models: string[]) => MODEL_ORDER.find((name) => models.includes(name)) ?? "base";

export async function whisperStatus(): Promise<{ ready: boolean; models: string[] } | null> {
  try {
    const response = await fetch("/api/subtitles/status");
    return response.ok ? ((await response.json()) as { ready: boolean; models: string[] }) : null;
  } catch {
    return null;
  }
}

function toWav(samples: Float32Array): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) => [...value].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  return new Blob([buffer], { type: "audio/wav" });
}

async function decode(item: MediaItem, signal: AbortSignal): Promise<Blob> {
  if (item.size > MAX_FILE_BYTES) throw new SubtitleError("subtitles.err.tooBig");
  let decoded: AudioBuffer;
  try {
    const bytes = await (await fetch(item.url, { signal })).arrayBuffer();
    decoded = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(bytes);
  } catch {
    signal.throwIfAborted();
    throw new SubtitleError("subtitles.err.audio");
  }
  const length = Math.min(decoded.length, MAX_SECONDS * SAMPLE_RATE);
  const mono = new Float32Array(length);
  for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
    const data = decoded.getChannelData(channel);
    for (let i = 0; i < length; i++) mono[i] += data[i] / decoded.numberOfChannels;
  }
  return toWav(mono);
}

const ERRORS: Record<string, TranslationKey> = {
  "whisper-missing": "subtitles.err.missing",
  "model-missing": "subtitles.err.model",
  busy: "subtitles.err.busy",
  "too-large": "subtitles.err.tooBig",
  timeout: "subtitles.err.timeout",
  "bad-audio": "subtitles.err.audio",
};
const errorKey = (code: unknown): TranslationKey => (typeof code === "string" && ERRORS[code]) || "subtitles.err.failed";

/** Bitta audio faylni Whisper'ga yuboradi va tayyor bo'lguncha kutadi. */
async function transcribe(wav: Blob, language: string, model: string, onProgress: (value: number) => void, signal: AbortSignal): Promise<Segment[]> {
  let response: Response;
  try {
    response = await fetch(`/api/subtitles/jobs?language=${encodeURIComponent(language)}&model=${encodeURIComponent(model)}`, { method: "POST", headers: { ...HEADERS, "content-type": "audio/wav" }, body: wav, signal });
  } catch {
    signal.throwIfAborted();
    throw new SubtitleError("subtitles.err.server");
  }
  if (!response.ok) throw new SubtitleError(errorKey(((await response.json().catch(() => ({}))) as { error?: string }).error));
  const { id } = (await response.json()) as { id: string };
  const cancel = () => void fetch(`/api/subtitles/jobs/${id}`, { method: "DELETE", headers: HEADERS }).catch(() => undefined);
  signal.addEventListener("abort", cancel, { once: true });
  try {
    for (;;) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      signal.throwIfAborted();
      let data: { state: string; progress: number; error?: string; segments?: Segment[] };
      try {
        data = (await (await fetch(`/api/subtitles/jobs/${id}`)).json()) as typeof data;
      } catch {
        throw new SubtitleError("subtitles.err.server");
      }
      onProgress(data.progress ?? 0);
      if (data.state === "done") return data.segments ?? [];
      if (data.state !== "running") throw new SubtitleError(errorKey(data.error));
    }
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

/** Uzun gapni o'qishga qulay bo'laklarga bo'ladi (vaqt harflar soniga mutanosib). */
function split(start: number, end: number, text: string): SubtitleCue[] {
  // Avval gap oxirlari (. ? !) bo'yicha, uzun gaplarni esa so'zlar bo'yicha bo'laklaymiz
  const parts: string[] = [];
  for (const sentence of text.trim().split(/(?<=[.!?…])\s+/)) {
    let line = "";
    for (const word of sentence.split(/\s+/).filter(Boolean)) {
      if (line && (line + " " + word).length > MAX_CUE_CHARS) {
        parts.push(line);
        line = word;
      } else line = line ? `${line} ${word}` : word;
    }
    if (line) parts.push(line);
  }
  const total = parts.reduce((sum, part) => sum + part.length, 0) || 1;
  let cursor = start;
  return parts.map((part) => {
    const next = cursor + ((end - start) * part.length) / total;
    const cue = { id: `${AUTO_PREFIX}${crypto.randomUUID()}`, start: Math.round(cursor * 100) / 100, end: Math.round(next * 100) / 100, text: part.slice(0, 200) };
    cursor = next;
    return cue;
  });
}

/** Timeline'dagi video kliplar tovushidan subtitr yasaydi. */
export async function autoSubtitles(
  media: MediaItem[],
  tracks: TimelineTracks,
  language: string,
  onProgress: (phase: "preparing" | "transcribing", value: number) => void,
  signal: AbortSignal,
): Promise<SubtitleCue[]> {
  const placed = layoutTrack(tracks.video).filter((entry) => entry.clip.volume > 0);
  const sources = [...new Set(placed.map((entry) => entry.clip.mediaId))]
    .map((id) => media.find((item) => item.id === id))
    .filter((item): item is MediaItem => item !== undefined && item.kind === "video" && item.status === "ready");
  if (sources.length === 0) throw new SubtitleError("subtitles.err.noVideo");

  const status = await whisperStatus();
  if (!status || !status.ready) throw new SubtitleError("subtitles.err.missing");
  const model = pickModel(status.models);

  const bySource = new Map<string, Segment[]>();
  for (const [index, item] of sources.entries()) {
    onProgress("preparing", index / sources.length);
    const wav = await decode(item, signal);
    signal.throwIfAborted();
    const segments = await transcribe(wav, language, model, (value) => onProgress("transcribing", (index + value) / sources.length), signal);
    bySource.set(item.id, segments);
  }

  const cues: SubtitleCue[] = [];
  for (const { clip, start } of placed) {
    for (const segment of bySource.get(clip.mediaId) ?? []) {
      const from = Math.max(segment.start, clip.inPoint);
      const to = Math.min(segment.end, clip.outPoint);
      if (to - from < 0.15) continue;
      cues.push(...split(start + (from - clip.inPoint), start + (to - clip.inPoint), segment.text));
    }
  }
  return cues.sort((a, b) => a.start - b.start);
}
