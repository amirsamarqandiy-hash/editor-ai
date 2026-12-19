import { useCallback, useEffect, useRef, useState } from "react";
import type { TranslationKey } from "../../i18n/uz";
import type { Motion2dProps } from "./scene/types";

/*
 * MP4 render: sozlamalar shu kompyuterdagi lokal xizmatga beriladi, u Remotion bilan videoni chiqaradi.
 * Foiz Remotion'ning o'zidan olinadi (tayyor kadrlar ulushi) — soxta foiz yo'q.
 */
export type RenderPhase = "browser" | "bundling" | "rendering" | "sound";
export type Motion2dRenderState =
  | { status: "idle" }
  | { status: "running"; phase: RenderPhase; progress: number }
  | { status: "done"; url: string; size: number }
  | { status: "error"; errorKey: TranslationKey };

export type Quality2d = "720p" | "1080p";

const API = "/api/motion2d";
const ERRORS: Record<string, TranslationKey> = {
  busy: "m2d.err.busy",
  "items-required": "m2d.err.items",
  "bad-params": "m2d.err.params",
  "browser-failed": "m2d.err.browser",
  "bundle-failed": "m2d.err.bundle",
  "render-failed": "m2d.err.render",
};
const errorKey = (code: unknown): TranslationKey => ERRORS[String(code)] ?? "m2d.err.server";
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function useMotion2dRender() {
  const [state, setState] = useState<Motion2dRenderState>({ status: "idle" });
  const jobRef = useRef<string | null>(null);
  const runRef = useRef(0);

  const stop = useCallback(() => {
    runRef.current += 1;
    const id = jobRef.current;
    jobRef.current = null;
    if (id) void fetch(`${API}/jobs/${id}`, { method: "DELETE", headers: { "x-editora": "1" } }).catch(() => undefined);
  }, []);

  // Sahifadan chiqilsa render to'xtatiladi
  useEffect(() => stop, [stop]);

  const start = useCallback(
    async (props: Motion2dProps, quality: Quality2d) => {
      stop();
      const run = runRef.current;
      setState({ status: "running", phase: "browser", progress: 0 });
      try {
        const response = await fetch(`${API}/jobs`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-editora": "1" },
          body: JSON.stringify({ ...props, quality }),
        });
        const data = (await response.json().catch(() => ({}))) as { id?: string; error?: string };
        if (!response.ok || !data.id) throw new Error(data.error ?? "server");
        jobRef.current = data.id;
        while (run === runRef.current) {
          await wait(1000);
          if (run !== runRef.current) return;
          const poll = await fetch(`${API}/jobs/${data.id}`);
          const job = (await poll.json().catch(() => ({}))) as { state?: string; phase?: RenderPhase; progress?: number; error?: string; size?: number };
          if (!poll.ok) throw new Error(job.error ?? "server");
          if (job.state === "done") {
            setState({ status: "done", url: `${API}/jobs/${data.id}/result`, size: job.size ?? 0 });
            return;
          }
          if (job.state === "error") throw new Error(job.error ?? "render-failed");
          setState({ status: "running", phase: job.phase ?? "rendering", progress: job.progress ?? 0 });
        }
      } catch (error) {
        if (run !== runRef.current) return;
        jobRef.current = null;
        setState({ status: "error", errorKey: error instanceof TypeError ? "m2d.err.server" : errorKey((error as Error).message) });
      }
    },
    [stop],
  );

  const cancel = useCallback(() => {
    stop();
    setState({ status: "idle" });
  }, [stop]);

  return { state, start, cancel };
}
