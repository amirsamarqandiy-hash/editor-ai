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
const MAX_CUE_CHARS = 28; // bitta qator: 9:16 kadrga sig'adi
const MIN_WORD_SECONDS = 0.18;
const JOIN_GAP = 0.35;
export const AUTO_PREFIX = "auto-";

export class SubtitleError extends Error {
  key: TranslationKey;
  constructor(key: TranslationKey) {
    super(key);
    this.key = key;
  }
}

export type Word = { start: number; end: number; word: string };
export type Segment = { start: number; end: number; text: string; words?: Word[] };
/** words: ekranda bitta so'z; lines: bitta qisqa qator (kadrga sig'adigan). */
export type SubtitleMode = "words" | "lines";
const HEADERS = { "x-editora": "1" };
/** Aniqroq model bo'lsa, o'shani ishlatamiz (kuchsiz kompyuterda sekinroq, lekin xato kamroq). */
const MODEL_ORDER = ["small", "base"];
/** O'zbekcha uchun o'zbek tiliga qayta o'qitilgan model (bor bo'lsa) ancha aniqroq. */
export const pickModel = (models: string[], language: string) =>
  (language === "uz" && models.includes("uz-small") ? "uz-small" : MODEL_ORDER.find((name) => models.includes(name))) ?? "base";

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

const makeCue = (start: number, end: number, text: string): SubtitleCue => ({
  id: `${AUTO_PREFIX}${crypto.randomUUID()}`,
  start: Math.round(start * 100) / 100,
  end: Math.round(end * 100) / 100,
  text: text.slice(0, 200),
});

/** So'zlarni berilgan rejimga ko'ra qatorlarga ajratadi (vaqtlar so'zlarning haqiqiy vaqtidan). */
function group(words: Word[], mode: SubtitleMode): { start: number; end: number; text: string }[] {
  if (mode === "words") {
    return words.map((word, index) => {
      const next = words[index + 1];
      // Orada kichik tanaffus bo'lsa, so'z keyingisigacha ko'rinib turadi (miltillamasligi uchun)
      let end = next && next.start - word.end <= JOIN_GAP ? next.start : word.end;
      end = Math.max(end, word.start + MIN_WORD_SECONDS);
      if (next) end = Math.min(end, Math.max(next.start, word.start + 0.05));
      return { start: word.start, end, text: word.word };
    });
  }
  const lines: { start: number; end: number; text: string }[] = [];
  let current: Word[] = [];
  const flush = () => {
    if (current.length) lines.push({ start: current[0].start, end: current[current.length - 1].end, text: current.map((w) => w.word).join(" ") });
    current = [];
  };
  for (const word of words) {
    const text = [...current, word].map((w) => w.word).join(" ");
    const gap = current.length ? word.start - current[current.length - 1].end : 0;
    if (current.length && (text.length > MAX_CUE_CHARS || gap > 0.8)) flush();
    current.push(word);
    if (/[.!?…]$/.test(word.word)) flush();
  }
  flush();
  return lines;
}

/** So'z vaqtlari bo'lmasa (kam uchraydi): gapni harflar soniga mutanosib bo'laklaymiz. */
function wordsOf(segment: Segment): Word[] {
  if (segment.words && segment.words.length > 0) return segment.words;
  const parts = segment.text.split(/\s+/).filter(Boolean);
  const total = parts.reduce((sum, part) => sum + part.length, 0) || 1;
  let cursor = segment.start;
  return parts.map((word) => {
    const next = cursor + ((segment.end - segment.start) * word.length) / total;
    const entry = { start: cursor, end: next, word };
    cursor = next;
    return entry;
  });
}

/** Timeline'dagi video kliplar tovushidan subtitr yasaydi. */
export async function autoSubtitles(
  media: MediaItem[],
  tracks: TimelineTracks,
  language: string,
  mode: SubtitleMode,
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
  const model = pickModel(status.models, language);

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
      // So'zlar kesilgan klip chegarasiga moslanadi
      const inside = wordsOf(segment)
        .map((word) => ({ word: word.word, start: Math.max(word.start, clip.inPoint), end: Math.min(word.end, clip.outPoint) }))
        .filter((word) => word.end - word.start >= 0.05)
        .map((word) => ({ word: word.word, start: start + (word.start - clip.inPoint), end: start + (word.end - clip.inPoint) }));
      for (const line of group(inside, mode)) cues.push(makeCue(line.start, line.end, line.text));
    }
  }
  return cues.sort((a, b) => a.start - b.start);
}
