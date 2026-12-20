import { useCallback, useEffect, useRef, useState } from "react";
import type { TranslationKey } from "../../../i18n/uz";
import { outputSize } from "../exportSize";
import { subtitleAnchor } from "../subtitles/placement";
import { layoutTrack, findAt } from "../timeline/timelineMath";
import { chainFor, type EffectInstance } from "../effects/types";
import type { TextItem } from "../effects/text/textTrack.ts";
import { AUDIO_TRACKS, TRACKS, type ExportSettings, type MediaItem, type Ratio, type SubtitleCue, type SubtitleStyle, type TimelineTracks } from "../types";

/*
 * Haqiqiy eksport: fayllar shu kompyuterdagi lokal xizmatga beriladi, u FFmpeg bilan MP4 yasaydi.
 * Progress FFmpeg'dan olinadi — taxminiy yoki soxta foiz yo'q.
 */

export type ExportState =
  | { status: "idle" }
  | { status: "uploading"; done: number; count: number }
  | { status: "rendering"; progress: number }
  | { status: "done"; url: string; size: number }
  | { status: "error"; errorKey: TranslationKey };

export type ExportRequest = {
  tracks: TimelineTracks;
  mediaById: Map<string, MediaItem>;
  ratio: Ratio;
  settings: ExportSettings;
  subtitles: SubtitleCue[];
  subtitleStyle: SubtitleStyle;
  effects: readonly EffectInstance[];
  texts: readonly TextItem[];
};

const API = "/api/export";
const HEADERS = { "x-editora": "1" };

const ERRORS: Record<string, TranslationKey> = {
  "ffmpeg-missing": "export.error.ffmpeg",
  busy: "export.error.busy",
  "bad-file": "export.error.file",
  "too-large": "export.error.tooLarge",
};

async function request<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(API + path, init);
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "render-failed");
  return data;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function useExport() {
  const [state, setState] = useState<ExportState>({ status: "idle" });
  const [available, setAvailable] = useState<boolean | null>(null);
  const controller = useRef<AbortController | null>(null);
  const jobId = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    request<{ ffmpeg: boolean }>("/status", {})
      .then((data) => alive && setAvailable(data.ffmpeg))
      .catch(() => alive && setAvailable(false));
    return () => {
      alive = false;
    };
  }, []);

  const release = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    if (jobId.current) fetch(`${API}/jobs/${jobId.current}`, { method: "DELETE", headers: HEADERS }).catch(() => undefined);
    jobId.current = null;
  }, []);

  useEffect(() => release, [release]);

  const reset = useCallback(() => {
    release();
    setState({ status: "idle" });
  }, [release]);

  const start = useCallback(
    async ({ tracks, mediaById, ratio, settings, subtitles, subtitleStyle, effects, texts }: ExportRequest) => {
      release();
      const abort = new AbortController();
      controller.current = abort;
      const { signal } = abort;
      try {
        const ids = [...new Set(TRACKS.flatMap((track) => tracks[track]).map((clip) => clip.mediaId))];
        setState({ status: "uploading", done: 0, count: ids.length });
        const json = { ...HEADERS, "content-type": "application/json" };
        const { id } = await request<{ id: string }>("/jobs", { method: "POST", headers: json, body: JSON.stringify({ files: ids.length }), signal });
        jobId.current = id;

        for (const [index, mediaId] of ids.entries()) {
          await request(`/jobs/${id}/files/${index}`, { method: "PUT", headers: HEADERS, body: mediaById.get(mediaId)!.file, signal });
          setState({ status: "uploading", done: index + 1, count: ids.length });
        }

        const clips = (list: TimelineTracks["video"]) =>
          list.map((clip) => ({ file: ids.indexOf(clip.mediaId), in: clip.inPoint, out: clip.outPoint, volume: clip.volume }));
        // Effektlar faqat video kliplarga: butun videoga qo'llanganlar + shu klipnikilar, ro'yxat tartibida
        const videoClips = tracks.video.map((clip) => ({ ...clips([clip])[0], effects: chainFor(effects, clip.id), speed: clip.speed ?? null, transition: clip.transition ?? null }));
        await request(`/jobs/${id}/start`, {
          method: "POST",
          headers: json,
          signal,
          body: JSON.stringify({
            ...outputSize(settings.resolution, ratio),
            fps: settings.fps,
            quality: settings.quality,
            video: videoClips,
            audio: AUDIO_TRACKS.map((track) => clips(tracks[track])),
            subtitleStyle,
            texts,
            subtitles: subtitles.map(({ start, end, text }) => {
              // Subtitr rasm ichida turishi uchun: shu paytda ko'rinayotgan video o'lchamidan joyi hisoblanadi
              const hit = findAt(layoutTrack(tracks.video), (start + end) / 2);
              const source = hit ? mediaById.get(hit.clip.mediaId) : undefined;
              return { start, end, text, y: subtitleAnchor(ratio, source?.width, source?.height) };
            }),
          }),
        });
        setState({ status: "rendering", progress: 0 });

        for (;;) {
          await wait(700);
          if (signal.aborted) return;
          const job = await request<{ state: string; progress: number; error?: string; size?: number }>(`/jobs/${id}`, { signal });
          if (job.state === "done") {
            setState({ status: "done", url: `${API}/jobs/${id}/result`, size: job.size ?? 0 });
            return;
          }
          if (job.state !== "rendering") throw new Error(job.error ?? "render-failed");
          setState({ status: "rendering", progress: job.progress });
        }
      } catch (error) {
        if (signal.aborted) return;
        const code = error instanceof Error ? error.message : "";
        setState({ status: "error", errorKey: ERRORS[code] ?? "export.error.failed" });
      }
    },
    [release],
  );

  return { state, available, start, reset };
}

export type ExportController = ReturnType<typeof useExport>;
