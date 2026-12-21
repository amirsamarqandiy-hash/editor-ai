import { useCallback, useEffect, useRef, useState } from "react";
import type { TranslationKey } from "../../../i18n/uz";
import type { ImageAsset, MotionSettings, RenderSettings } from "../types";

/*
 * Haqiqiy 3D render: sozlamalar va rasmlar shu kompyuterdagi lokal xizmatga beriladi, u Blender'ni ishga tushiradi.
 * Progress Blender'ning o'zidan olinadi (tayyor kadrlar soni) — soxta foiz yo'q.
 */

export type RenderState =
  | { status: "idle" }
  | { status: "uploading" }
  | { status: "preparing"; phase?: "queued" | "running" }
  | { status: "rendering"; frame: number; total: number; rate: number | null }
  | { status: "done"; url: string; size: number }
  | { status: "error"; errorKey: TranslationKey };

export type RenderTarget = "local" | "gpu";

export type RenderRequest = {
  target: RenderTarget;
  motion: MotionSettings;
  settings: RenderSettings;
  logo?: ImageAsset;
  product?: ImageAsset;
  /** "Videoga effekt" shabloni uchun foydalanuvchi videosi. */
  video?: File;
};

const API = "/api/render";
const HEADERS = { "x-editora": "1" };
const IMAGE_SIDE = 1024;

const ERRORS: Record<string, TranslationKey> = {
  "blender-missing": "motion.render.error.blender",
  busy: "motion.render.error.busy",
  "product-required": "motion.render.error.product",
  "bad-image": "motion.render.error.image",
  "too-large": "motion.render.error.image",
  timeout: "motion.render.error.timeout",
  "bad-params": "motion.render.error.params",
  "bad-request": "motion.render.error.params",
  "gpu-not-configured": "motion.render.error.gpuSetup",
  "gpu-bad-key": "motion.render.error.gpuKey",
  "gpu-bad-endpoint": "motion.render.error.gpuEndpoint",
  "gpu-unreachable": "motion.render.error.gpuNet",
  "gpu-failed": "motion.render.error.gpuFailed",
  "video-required": "motion.render.needVideo",
  "image-required": "motion.render.needImage",
  "video-local-only": "motion.render.error.videoLocal",
  "bad-video": "motion.render.error.video",
  "video-too-large": "motion.asset.errorVideoSize",
};

async function request<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(API + path, init);
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "blender-failed");
  return data;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Rasmni PNG ga aylantiradi (SVG ham, katta rasm ham): server faqat PNG/JPEG/WEBP oladi. */
function toPng(asset: ImageAsset): Promise<Blob> {
  const scale = Math.min(1, IMAGE_SIDE / Math.max(asset.width, asset.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(asset.width * scale));
  canvas.height = Math.max(1, Math.round(asset.height * scale));
  const context = canvas.getContext("2d");
  if (!context) return Promise.reject(new Error("bad-image"));
  context.drawImage(asset.image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("bad-image"))), "image/png"));
}

export function useBlenderRender() {
  const [state, setState] = useState<RenderState>({ status: "idle" });
  const [available, setAvailable] = useState<boolean | null>(null);
  const [gpuAvailable, setGpuAvailable] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const jobId = useRef<string | null>(null);

  const refresh = useCallback(() => {
    request<{ blender: boolean; gpu: boolean }>("/status", {})
      .then((data) => {
        setAvailable(data.blender);
        setGpuAvailable(data.gpu);
      })
      .catch(() => setAvailable(false));
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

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
    async ({ target, motion, settings, logo, product, video }: RenderRequest) => {
      release();
      const abort = new AbortController();
      controller.current = abort;
      const { signal } = abort;
      try {
        setState({ status: "uploading" });
        const json = { ...HEADERS, "content-type": "application/json" };
        const { id } = await request<{ id: string }>("/jobs", { method: "POST", headers: json, body: JSON.stringify({ target }), signal });
        jobId.current = id;

        const uses = motion.template === "product-spin" ? { logo, product } : motion.template === "image-3d" || motion.template === "story" ? { product } : { logo };
        for (const [slot, asset] of Object.entries(uses)) {
          if (!asset) continue;
          await request(`/jobs/${id}/images/${slot}`, { method: "PUT", headers: HEADERS, body: await toPng(asset), signal });
        }

        if (motion.template === "video-fx") {
          if (!video) throw new Error("video-required");
          await request(`/jobs/${id}/video`, { method: "PUT", headers: HEADERS, body: video, signal });
        }

        await request(`/jobs/${id}/start`, {
          method: "POST",
          headers: json,
          signal,
          body: JSON.stringify({
            template: motion.template,
            camera: motion.camera,
            headline: motion.headline,
            subtitle: motion.subtitle,
            colors: motion.colors,
            material: motion.material,
            duration: Math.min(15, Math.max(1, Math.round(motion.duration))),
            ratio: motion.ratio,
            resolution: settings.resolution,
            fps: settings.fps,
            quality: settings.quality,
          }),
        });
        setState({ status: "preparing" });

        for (;;) {
          await wait(1500);
          if (signal.aborted) return;
          const job = await request<{ state: string; frame: number; total: number; rate: number | null; phase?: "queued" | "running"; error?: string; size?: number }>(`/jobs/${id}`, { signal });
          if (job.state === "done") {
            setState({ status: "done", url: `${API}/jobs/${id}/result`, size: job.size ?? 0 });
            return;
          }
          if (job.state !== "rendering") throw new Error(job.error ?? "blender-failed");
          setState(job.frame > 0 ? { status: "rendering", frame: job.frame, total: job.total, rate: job.rate } : { status: "preparing", phase: job.phase });
        }
      } catch (error) {
        if (signal.aborted) return;
        const code = error instanceof Error ? error.message : "";
        setState({ status: "error", errorKey: ERRORS[code] ?? "motion.render.error.failed" });
      }
    },
    [release],
  );

  return { state, available, gpuAvailable, refresh, start, reset };
}

export type BlenderRenderController = ReturnType<typeof useBlenderRender>;
