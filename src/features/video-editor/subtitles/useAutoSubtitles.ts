import { useCallback, useEffect, useRef, useState } from "react";
import type { TranslationKey } from "../../../i18n/uz";
import type { MediaItem, SubtitleCue, TimelineTracks } from "../types";
import { autoSubtitles, SubtitleError, whisperStatus, type SubtitleMode } from "./autoSubtitles";

export type AutoState =
  | { phase: "idle" }
  | { phase: "preparing" | "transcribing"; progress: number }
  | { phase: "done"; count: number }
  | { phase: "error"; key: TranslationKey };

/** Whisper holati va ishga tushirish/bekor qilish. */
export function useAutoSubtitles(media: MediaItem[], tracks: TimelineTracks) {
  const [state, setState] = useState<AutoState>({ phase: "idle" });
  const [ready, setReady] = useState<boolean | null>(null);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    let alive = true;
    void whisperStatus().then((status) => alive && setReady(status ? status.ready : false));
    return () => {
      alive = false;
      controller.current?.abort();
    };
  }, []);

  const start = useCallback(
    async (language: string, mode: SubtitleMode): Promise<SubtitleCue[] | null> => {
      controller.current?.abort();
      const abort = new AbortController();
      controller.current = abort;
      setState({ phase: "preparing", progress: 0 });
      try {
        const cues = await autoSubtitles(media, tracks, language, mode, (phase, progress) => setState({ phase, progress }), abort.signal);
        if (abort.signal.aborted) return null;
        setState({ phase: "done", count: cues.length });
        return cues;
      } catch (error) {
        if (abort.signal.aborted) {
          setState({ phase: "idle" });
          return null;
        }
        setState({ phase: "error", key: error instanceof SubtitleError ? error.key : "subtitles.err.failed" });
        return null;
      }
    },
    [media, tracks],
  );

  const cancel = useCallback(() => controller.current?.abort(), []);
  return { state, ready, start, cancel };
}
