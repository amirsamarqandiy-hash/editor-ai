import type { TranslationKey } from "../../../i18n/uz";
import type { MediaItem } from "../types";
import { BEAT_SAMPLE_RATE, detectBeats, type BeatAnalysis } from "./beats";
import { buildVideoInfo, type RawSample, type VideoInfo } from "./shots";

/*
 * Brauzerda musiqa va videoni o'qib, tahlilga tayyorlaydi (hammasi shu kompyuterda, internetsiz).
 * Hisob-kitobning o'zi beats.ts va shots.ts da.
 */

/** Foydalanuvchiga ko'rsatiladigan tahlil xatosi. */
export class AnalyzeError extends Error {
  readonly key: TranslationKey;
  constructor(key: TranslationKey) {
    super(key);
    this.key = key;
  }
}

const MAX_AUDIO_BYTES = 150 * 1024 * 1024;
const MAX_AUDIO_SECONDS = 15 * 60;
const MAX_SAMPLES = 160;

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// ---------- Musiqa ----------
export async function analyzeAudio(item: MediaItem, signal: AbortSignal): Promise<BeatAnalysis> {
  if (item.size > MAX_AUDIO_BYTES) throw new AnalyzeError("ai.err.tooBig");
  let decoded: AudioBuffer;
  try {
    const bytes = await (await fetch(item.url, { signal })).arrayBuffer();
    decoded = await new OfflineAudioContext(1, 1, BEAT_SAMPLE_RATE).decodeAudioData(bytes);
  } catch (error) {
    if (signal.aborted) throw error;
    throw new AnalyzeError("ai.err.audio");
  }
  signal.throwIfAborted();
  await tick();

  // Kanallar o'rtachasi, uzun fayllarning faqat boshi (xotirani tejash)
  const length = Math.min(decoded.length, Math.floor(MAX_AUDIO_SECONDS * decoded.sampleRate));
  const mono = new Float32Array(length);
  for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
    const data = decoded.getChannelData(channel);
    for (let i = 0; i < length; i++) mono[i] += data[i] / decoded.numberOfChannels;
  }
  return detectBeats(mono, decoded.sampleRate);
}

// ---------- Video ----------
function seek(video: HTMLVideoElement, time: number, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (ok: boolean) => {
      clearTimeout(timer);
      video.removeEventListener("seeked", onSeeked);
      signal.removeEventListener("abort", onAbort);
      resolve(ok);
    };
    const onSeeked = () => done(true);
    const onAbort = () => done(false);
    video.addEventListener("seeked", onSeeked, { once: true });
    signal.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => done(false), 5000);
    if (Math.abs(video.currentTime - time) < 0.001 && video.readyState >= 2) done(true);
    else video.currentTime = time;
  });
}

/** Videodan o'rtacha har 0.5-1 soniyada bitta kichik kadr olib, sahnalar va "yaxshi kadr" baholarini topadi. */
export async function analyzeVideo(item: MediaItem, signal: AbortSignal, onProgress: (share: number) => void): Promise<VideoInfo> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = item.url;
  try {
    await new Promise<void>((resolve, reject) => {
      video.addEventListener("loadeddata", () => resolve(), { once: true });
      video.addEventListener("error", () => reject(new AnalyzeError("ai.err.video")), { once: true });
    });

    const duration = item.duration;
    const step = Math.max(0.5, duration / MAX_SAMPLES);
    const times: number[] = [];
    for (let t = 0; t < duration - 0.05; t += step) times.push(t);
    if (times.length === 0) times.push(0);

    const W = 64;
    const H = 36;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new AnalyzeError("ai.err.video");

    const raw: RawSample[] = [];
    let previous: Float32Array | null = null;
    for (let i = 0; i < times.length; i++) {
      signal.throwIfAborted();
      if (await seek(video, times[i], signal)) {
        context.drawImage(video, 0, 0, W, H);
        const pixels = context.getImageData(0, 0, W, H).data;
        const gray = new Float32Array(W * H);
        let lum = 0;
        for (let p = 0; p < W * H; p++) {
          gray[p] = (0.299 * pixels[p * 4] + 0.587 * pixels[p * 4 + 1] + 0.114 * pixels[p * 4 + 2]) / 255;
          lum += gray[p];
        }
        let sharp = 0;
        for (let y = 0; y < H - 1; y++) {
          for (let x = 0; x < W - 1; x++) sharp += Math.abs(gray[y * W + x + 1] - gray[y * W + x]) + Math.abs(gray[(y + 1) * W + x] - gray[y * W + x]);
        }
        let diff = 0;
        if (previous) for (let p = 0; p < W * H; p++) diff += Math.abs(gray[p] - previous[p]);
        raw.push({ t: times[i], diff: previous ? diff / (W * H) : 0, lum: lum / (W * H), sharp: sharp / (2 * W * H) });
        previous = gray;
      }
      onProgress((i + 1) / times.length);
      if (i % 8 === 7) await tick();
    }
    signal.throwIfAborted();
    if (raw.length === 0) throw new AnalyzeError("ai.err.video");
    return buildVideoInfo(item.id, duration, raw);
  } finally {
    video.removeAttribute("src");
    video.load();
  }
}
