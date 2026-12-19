/*
 * 2D Motion Studio: Remotion bilan MP4 render (shu kompyuterda, bepul, internetga ma'lumot chiqmaydi).
 *
 *   GET    /api/motion2d/status           → { sound }
 *   POST   /api/motion2d/jobs             body: shablon sozlamalari + { quality: "720p" | "1080p" }
 *   GET    /api/motion2d/jobs/:id         → { state, phase, progress, error, size }
 *   GET    /api/motion2d/jobs/:id/result  → tayyor MP4
 *   DELETE /api/motion2d/jobs/:id         → bekor qilish
 *
 * Birinchi renderda Remotion brauzer dvigatelini (Chrome Headless Shell, ~100 MB) bir marta yuklab oladi.
 * Animatsiya kodi (src/features/motion2d/scene) bir marta to'planadi va keyin qayta ishlatiladi.
 */
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, rename, rm, stat, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { ApiError, checkOrigin, readJson, send } from "./common.ts";
import { findTool } from "./exportApi.ts";
import { makeSoundtrack } from "./soundtrack.ts";

const ROOT = join(tmpdir(), "editora-motion2d");
const ENTRY = join(process.cwd(), "src", "features", "motion2d", "scene", "entry.tsx");
const SECONDS = 8;
const TEMPLATES = ["kinetic", "list", "stats"] as const;
const RATIOS = ["9:16", "16:9", "1:1"] as const;
const MAX_ITEMS = { kinetic: 0, list: 5, stats: 3 } as const;

type Phase = "browser" | "bundling" | "rendering" | "sound";
type Job = {
  id: string;
  dir: string;
  state: "running" | "done" | "error" | "cancelled";
  phase: Phase;
  progress: number;
  error?: string;
  size?: number;
  cancel?: () => void;
};

const jobs = new Map<string, Job>();
let bundled: Promise<string> | null = null;

function text(value: unknown, limit: number, required: boolean): string {
  if (typeof value !== "string") throw new ApiError(400, "bad-params");
  const clean = Array.from(value).filter((ch) => ch.charCodeAt(0) >= 32).join("").trim();
  if ((required && !clean) || clean.length > limit) throw new ApiError(400, "bad-params");
  return clean;
}

function oneOf<T extends string>(value: unknown, options: readonly T[]): T {
  if (!options.includes(value as T)) throw new ApiError(400, "bad-params");
  return value as T;
}

function color(value: unknown): string {
  if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) throw new ApiError(400, "bad-params");
  return value;
}

function parseProps(body: Record<string, unknown>) {
  const template = oneOf(body.template, TEMPLATES);
  const rawItems = Array.isArray(body.items) ? body.items : [];
  const items = rawItems.slice(0, MAX_ITEMS[template]).map((item) => text(item, 60, false)).filter(Boolean);
  if (template !== "kinetic" && items.length === 0) throw new ApiError(400, "items-required");
  return {
    template,
    ratio: oneOf(body.ratio, RATIOS),
    title: text(body.title, 80, true),
    subtitle: text(body.subtitle ?? "", 80, false),
    items,
    accent: color(body.accent),
    background: color(body.background),
    text: color(body.text),
  };
}

/** Animatsiya kodini Remotion uchun to'playdi (server ishlab turgan vaqtda bir marta). */
function getBundle(job: Job): Promise<string> {
  if (!bundled) {
    bundled = (async () => {
      const { bundle } = await import("@remotion/bundler");
      return bundle({ entryPoint: ENTRY, outDir: join(ROOT, "bundle"), onProgress: (percent) => (job.progress = percent / 100) });
    })();
    bundled.catch(() => (bundled = null));
  }
  return bundled;
}

async function addSound(file: string, dir: string): Promise<void> {
  const ffmpeg = findTool("ffmpeg");
  if (!ffmpeg) return;
  const wav = join(dir, "sound.wav");
  const mixed = join(dir, "with-sound.mp4");
  await writeFile(wav, makeSoundtrack(SECONDS));
  await new Promise<void>((resolve, reject) => {
    const child = spawn(ffmpeg, ["-v", "error", "-y", "-i", file, "-i", wav, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", mixed], { stdio: "ignore", windowsHide: true });
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}`))));
  });
  await rename(mixed, file);
}

async function run(job: Job, props: ReturnType<typeof parseProps>, scale: number, sound: boolean) {
  const renderer = await import("@remotion/renderer");
  const { cancelSignal, cancel } = renderer.makeCancelSignal();
  job.cancel = cancel;
  const output = join(job.dir, "result.mp4");
  try {
    job.phase = "browser";
    await renderer.ensureBrowser({
      onBrowserDownload: () => ({ version: null, onProgress: ({ percent }) => (job.progress = percent) }),
    });
    if (job.state !== "running") return;
    job.phase = "bundling";
    job.progress = 0;
    const serveUrl = await getBundle(job);
    if (job.state !== "running") return;
    job.phase = "rendering";
    job.progress = 0;
    const composition = await renderer.selectComposition({ serveUrl, id: "Editora2D", inputProps: props });
    await renderer.renderMedia({
      composition,
      serveUrl,
      codec: "h264",
      outputLocation: output,
      inputProps: props,
      scale,
      crf: 20,
      concurrency: 1, // kuchsiz kompyuter: bitta brauzer oynasi
      muted: true,
      cancelSignal,
      onProgress: ({ progress }) => (job.progress = progress),
    });
    if (sound) {
      job.phase = "sound";
      await addSound(output, job.dir).catch((error: unknown) => console.error("[motion2d] ovoz qo'shilmadi:", error));
    }
    job.size = (await stat(output)).size;
    job.progress = 1;
    job.state = "done";
  } catch (error) {
    if (job.state === "cancelled") return;
    console.error("[motion2d]", error);
    job.state = "error";
    job.error = job.phase === "browser" ? "browser-failed" : job.phase === "bundling" ? "bundle-failed" : "render-failed";
  }
}

async function discard(job: Job) {
  if (job.state === "running") {
    job.state = "cancelled";
    job.cancel?.();
  }
  jobs.delete(job.id);
  await rm(job.dir, { recursive: true, force: true }).catch(() => undefined);
}

async function handle(req: IncomingMessage, res: ServerResponse, path: string) {
  checkOrigin(req);

  if (req.method === "GET" && path === "/status") return send(res, 200, { sound: Boolean(findTool("ffmpeg")) });

  if (req.method === "POST" && path === "/jobs") {
    const body = await readJson(req, 16 * 1024);
    const props = parseProps(body);
    if ([...jobs.values()].some((job) => job.state === "running")) throw new ApiError(409, "busy");
    await Promise.all([...jobs.values()].map(discard));
    const id = randomUUID();
    const dir = join(ROOT, id);
    await mkdir(dir, { recursive: true });
    const job: Job = { id, dir, state: "running", phase: "browser", progress: 0 };
    jobs.set(id, job);
    void run(job, props, body.quality === "1080p" ? 1 : 2 / 3, body.sound !== false);
    return send(res, 202, { id });
  }

  const match = /^\/jobs\/([0-9a-f-]{36})(?:\/(result))?$/.exec(path);
  const job = match ? jobs.get(match[1]) : undefined;
  if (!match || !job) throw new ApiError(404, "not-found");

  if (req.method === "GET" && match[2] === "result") {
    if (job.state !== "done" || !job.size) throw new ApiError(409, "not-ready");
    res.setHeader("content-type", "video/mp4");
    res.setHeader("content-length", String(job.size));
    res.setHeader("content-disposition", 'attachment; filename="editora-2d.mp4"');
    await pipeline(createReadStream(join(job.dir, "result.mp4")), res);
    return;
  }
  if (req.method === "GET" && !match[2]) {
    return send(res, 200, { state: job.state, phase: job.phase, progress: Math.round(job.progress * 1000) / 1000, error: job.error, size: job.size });
  }
  if (req.method === "DELETE" && !match[2]) {
    await discard(job);
    return send(res, 200, {});
  }
  throw new ApiError(404, "not-found");
}

/** `/api/motion2d` ostidagi so'rovlarni qayta ishlaydi. */
export function motion2dApi(req: IncomingMessage, res: ServerResponse) {
  const path = (req.url ?? "/").split("?")[0];
  handle(req, res, path).catch((error: unknown) => {
    if (res.headersSent) return res.destroy();
    const status = error instanceof ApiError ? error.status : 500;
    if (!(error instanceof ApiError)) console.error("[motion2d]", error);
    send(res, status, { error: error instanceof ApiError ? error.message : "render-failed" });
  });
}
