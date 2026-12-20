import { useCallback, useEffect, useRef, useState } from "react";
import type { TranslationKey } from "../../../i18n/uz";
import type { VideoAsset } from "../types";

/*
 * "Videoga effekt" shabloni uchun video yuklash. Video faqat shu brauzerda ochiladi;
 * render boshlanganda shu kompyuterdagi lokal serverga beriladi (internetga emas).
 * Video haqiqatan o'qilmaguncha (o'lcham va davomiylik ma'lum bo'lmaguncha) "yuklandi" deb ko'rsatilmaydi.
 */

export const VIDEO_ACCEPT = "video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm";
const ALLOWED_EXT = ["mp4", "mov", "m4v", "webm"];
export const VIDEO_MAX_BYTES = 500 * 1024 * 1024;

type State = { asset?: VideoAsset; loading: boolean; errorKey?: TranslationKey };

export function validateVideo(file: File): TranslationKey | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!ALLOWED_EXT.includes(ext)) return "motion.asset.errorVideoFormat";
  if (file.size === 0) return "motion.asset.errorEmpty";
  if (file.size > VIDEO_MAX_BYTES) return "motion.asset.errorVideoSize";
  return null;
}

function readVideo(file: File): Promise<VideoAsset> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  return new Promise<VideoAsset>((resolve, reject) => {
    video.onloadeddata = () => {
      if (!video.videoWidth || !video.videoHeight || !Number.isFinite(video.duration) || video.duration <= 0) {
        reject(new Error("unreadable"));
        return;
      }
      resolve({ file, name: file.name, size: file.size, url, width: video.videoWidth, height: video.videoHeight, duration: video.duration, video });
    };
    video.onerror = () => reject(new Error("unreadable"));
    video.src = url;
  }).catch((error: unknown) => {
    video.removeAttribute("src");
    URL.revokeObjectURL(url);
    throw error;
  });
}

function release(asset?: VideoAsset) {
  if (!asset) return;
  asset.video.pause();
  asset.video.removeAttribute("src");
  asset.video.load();
  URL.revokeObjectURL(asset.url);
}

export function useVideoAsset() {
  const [state, setState] = useState<State>({ loading: false });
  const requestId = useRef(0);
  const current = useRef<VideoAsset | undefined>(undefined);

  /** Video haqiqatan o'qilsa, uni qaytaradi; bo'lmasa `undefined`. */
  const setFile = useCallback(async (file: File): Promise<VideoAsset | undefined> => {
    const invalid = validateVideo(file);
    if (invalid) {
      setState((prev) => ({ ...prev, loading: false, errorKey: invalid }));
      return undefined;
    }
    const id = ++requestId.current;
    setState((prev) => ({ ...prev, loading: true, errorKey: undefined }));
    try {
      const asset = await readVideo(file);
      if (id !== requestId.current) {
        release(asset);
        return undefined;
      }
      release(current.current);
      current.current = asset;
      setState({ asset, loading: false });
      return asset;
    } catch {
      if (id !== requestId.current) return undefined;
      setState((prev) => ({ ...prev, loading: false, errorKey: "motion.asset.errorVideoUnreadable" }));
      return undefined;
    }
  }, []);

  const clear = useCallback(() => {
    requestId.current += 1;
    release(current.current);
    current.current = undefined;
    setState({ loading: false });
  }, []);

  useEffect(() => () => release(current.current), []);

  return { state, setFile, clear };
}
