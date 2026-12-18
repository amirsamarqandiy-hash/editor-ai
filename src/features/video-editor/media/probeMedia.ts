import type { TranslationKey } from "../../../i18n/uz";
import type { MediaKind } from "../types";

/*
 * Faylni brauzerning o'zida ochib, haqiqiy ma'lumotlarini o'qiydi:
 * davomiylik, o'lcham (video uchun) va kichik rasm.
 * Agar brauzer faylni o'qiy olmasa (masalan, qo'llab-quvvatlanmaydigan kodek), xato qaytaradi —
 * fayl "tayyor" deb ko'rsatilmaydi.
 */

export type ProbeResult = {
  duration: number;
  width?: number;
  height?: number;
  thumbnail?: string;
};

export class ProbeError extends Error {
  readonly key: TranslationKey;
  constructor(key: TranslationKey) {
    super(key);
    this.key = key;
  }
}

const TIMEOUT_MS = 30_000;
const THUMB_WIDTH = 192;

function waitFor(el: HTMLMediaElement, event: string, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      el.removeEventListener(event, onEvent);
      el.removeEventListener("error", onError);
      signal.removeEventListener("abort", onAbort);
    };
    const onEvent = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new ProbeError("import.error.unreadable"));
    };
    const onAbort = () => {
      cleanup();
      reject(new DOMException("Aborted", "AbortError"));
    };
    el.addEventListener(event, onEvent, { once: true });
    el.addEventListener("error", onError, { once: true });
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/** Ba'zi WebM fayllar (masalan, ekran yozuvlari) davomiylikni "cheksiz" deb beradi — oxiriga sakrab aniqlaymiz. */
async function resolveDuration(el: HTMLMediaElement, signal: AbortSignal): Promise<number> {
  if (Number.isFinite(el.duration) && el.duration > 0) return el.duration;
  const durationKnown = new Promise<void>((resolve) => {
    const check = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        el.removeEventListener("durationchange", check);
        el.removeEventListener("timeupdate", check);
        resolve();
      }
    };
    el.addEventListener("durationchange", check);
    el.addEventListener("timeupdate", check);
  });
  el.currentTime = 1e101;
  await Promise.race([durationKnown, waitFor(el, "__never__", signal)]);
  // Joyni 0 ga qaytarmaymiz: kichik rasm olishda baribir kerakli joyga o'tiladi.
  return el.duration;
}

async function captureThumbnail(video: HTMLVideoElement, duration: number, signal: AbortSignal): Promise<string | undefined> {
  if (!video.videoWidth || !video.videoHeight) return undefined;
  const target = Math.min(1, duration * 0.1);
  // Agar video allaqachon shu joyda bo'lsa, "seeked" kelmaydi — biroz siljitamiz.
  video.currentTime = Math.abs(video.currentTime - target) < 0.001 ? target + 0.01 : target;
  await waitFor(video, "seeked", signal);
  const canvas = document.createElement("canvas");
  canvas.width = THUMB_WIDTH;
  canvas.height = Math.round((THUMB_WIDTH * video.videoHeight) / video.videoWidth);
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  try {
    return canvas.toDataURL("image/jpeg", 0.72);
  } catch {
    return undefined;
  }
}

export async function probeMedia(url: string, kind: MediaKind, signal: AbortSignal): Promise<ProbeResult> {
  const el = kind === "video" ? document.createElement("video") : document.createElement("audio");
  el.preload = kind === "video" ? "metadata" : "auto";
  el.muted = true;
  if (el instanceof HTMLVideoElement) el.playsInline = true;

  const timeout = new AbortController();
  const timer = window.setTimeout(() => timeout.abort(), TIMEOUT_MS);
  const combined = AbortSignal.any([signal, timeout.signal]);

  try {
    el.src = url;
    await waitFor(el, "loadedmetadata", combined);
    const duration = await resolveDuration(el, combined);
    if (!Number.isFinite(duration) || duration <= 0) throw new ProbeError("import.error.unreadable");

    if (el instanceof HTMLVideoElement) {
      if (!el.videoWidth || !el.videoHeight) throw new ProbeError("import.error.noVideoTrack");
      // "seeked" hodisasi kadr tayyor bo'lganini bildiradi — alohida "loadeddata" kutilmaydi
      // (u faqat bir marta keladi va oldinroq o'tib ketgan bo'lishi mumkin).
      const thumbnail = await captureThumbnail(el, duration, combined);
      return { duration, width: el.videoWidth, height: el.videoHeight, thumbnail };
    }
    // Audio sifatida tanlangan videoda ovoz borligini tekshirish (brauzer buni qo'llasa)
    const capture = (el as HTMLMediaElement & { captureStream?: () => MediaStream }).captureStream;
    if (capture) {
      if (el.readyState < 2) await waitFor(el, "loadeddata", combined);
      if (capture.call(el).getAudioTracks().length === 0) throw new ProbeError("import.error.noAudioTrack");
    }
    return { duration };
  } catch (error) {
    if (timeout.signal.aborted && !signal.aborted) throw new ProbeError("import.error.timeout");
    throw error;
  } finally {
    window.clearTimeout(timer);
    el.removeAttribute("src");
    el.load();
  }
}
