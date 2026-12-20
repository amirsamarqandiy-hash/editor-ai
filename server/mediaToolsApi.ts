/*
 * Media vositalari (faqat shu kompyuterda): jimliklarni kesish (auto-editor), sahnalarga bo'lish (PySceneDetect),
 * ovozni ajratish (Demucs), fonni olib tashlash (rembg). Fayl internetga chiqmaydi, modellar oldindan yuklangan.
 *
 * Keyinchalik GPU yoki tashqi API ulanganda faqat shu fayldagi `run` almashtiriladi: ilova (frontend) o'zgarmaydi,
 * API kalitlari faqat serverda turadi.
 *
 * Xavfsizlik: faqat localhost, argumentlar ro'yxat shaklida (shell yo'q), raqamlar tekshiriladi,
 * fayl nomlarini server beradi, bir vaqtda bitta ish.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { mkdir, rm, stat } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ApiError, checkOrigin, send } from "./common.ts";
import { findTool } from "./exportApi.ts";

const ROOT = join(tmpdir(), "editora-media-tools");
const BASE = process.env.EDITORA_DATA_DIR || join(homedir(), "editora-data");
const VENV = join(BASE, "media-venv");
const MODELS = join(BASE, "media-models");
const MAX_BYTES = 2 * 1024 * 1024 * 1024;
const TIMEOUT_MS = 3 * 60 * 60 * 1000;

export type MediaTool = "silence" | "scenes" | "stems" | "bgremove";
/** Har vosita uchun eng uzun bo'lak (soniya): og'ir vazifalar kuchsiz kompyuterda soatlab ketmasligi uchun. */
const MAX_SECONDS: Record<MediaTool, number> = { silence: 3600, scenes: 3600, stems: 600, bgremove: 120 };
const OUTPUT_FILES = new Set(["vocals.wav", "music.wav", "video.mp4"]);

type Job = {
  id: string;
  dir: string;
  tool: MediaTool;
  state: "running" | "done" | "error" | "cancelled";
  progress: number;
  result?: { ranges?: number[][]; cuts?: number[]; files?: string[] };
  error?: string;
  child?: ChildProcess;
};

const jobs = new Map<string, Job>();

const python = () => [join(VENV, "Scripts", "python.exe"), join(VENV, "bin", "python")].find((path) => existsSync(path)) ?? null;
const sitePackages = (name: string) => [join(VENV, "Lib", "site-packages", name), join(VENV, "lib", "site-packages", name)].some((path) => existsSync(path));
const scriptPath = () => join(process.cwd(), "tools", "media", "run.py");

/** Qaysi vositalar o'rnatilgan (paket va modeli bilan). */
export function toolStatus(): Record<MediaTool, boolean> {
  const base = Boolean(python() && existsSync(scriptPath()) && findTool("ffmpeg"));
  return {
    silence: base && [join(VENV, "Scripts", "auto-editor.exe"), join(VENV, "bin", "auto-editor")].some((path) => existsSync(path)),
    scenes: base && sitePackages("scenedetect") && sitePackages("cv2"),
    stems: base && sitePackages("demucs") && existsSync(join(MODELS, "hf", "hub", "models--adefossez--HTDemucs")),
    bgremove: base && sitePackages("rembg") && ["u2net", "u2netp"].every((name) => existsSync(join(MODELS, "u2net", "models", name, `${name}.onnx`))),
  };
}

function number(query: URLSearchParams, key: string, min: number, max: number): number {
  const value = Number(query.get(key));
  if (!Number.isFinite(value) || value < min || value > max) throw new ApiError(400, "bad-request");
  return value;
}

/** Vositaga xos qo'shimcha argumentlar (faqat tekshirilgan qiymatlar). */
function extraArgs(tool: MediaTool, query: URLSearchParams): string[] {
  switch (tool) {
    case "silence":
      return [String(number(query, "threshold", -60, -10)), String(number(query, "margin", 0, 1))];
    case "scenes":
      return [String(number(query, "threshold", 10, 60))];
    case "stems": {
      const keep = query.get("keep") ?? "";
      if (!["vocals", "music"].includes(keep)) throw new ApiError(400, "bad-request");
      return [keep];
    }
    case "bgremove": {
      const background = query.get("background") ?? "";
      const quality = query.get("quality") ?? "";
      if (!["black", "white", "green", "blur"].includes(background) || !["fast", "best"].includes(quality)) throw new ApiError(400, "bad-request");
      return [background, quality];
    }
  }
}

function cleanResult(value: unknown): Job["result"] {
  const data = (value ?? {}) as Record<string, unknown>;
  const finite = (item: unknown): item is number => typeof item === "number" && Number.isFinite(item) && item >= 0;
  const out: NonNullable<Job["result"]> = {};
  if (Array.isArray(data.ranges)) out.ranges = data.ranges.filter((pair): pair is number[] => Array.isArray(pair) && pair.length === 2 && finite(pair[0]) && finite(pair[1]) && pair[1] > pair[0]).slice(0, 2000);
  if (Array.isArray(data.cuts)) out.cuts = data.cuts.filter(finite).slice(0, 2000);
  if (Array.isArray(data.files)) out.files = data.files.filter((name): name is string => typeof name === "string" && OUTPUT_FILES.has(name));
  return out;
}

function run(job: Job, exe: string, ffmpeg: string, input: string, start: number, end: number, extra: string[]) {
  const env = { ...process.env, TORCH_HOME: join(MODELS, "torch"), HF_HOME: join(MODELS, "hf"), U2NET_HOME: join(MODELS, "u2net"), HF_HUB_OFFLINE: "1", HF_HUB_DISABLE_SYMLINKS_WARNING: "1", PYTHONIOENCODING: "utf-8" };
  const child = spawn(exe, ["-I", scriptPath(), job.tool, ffmpeg, input, job.dir, String(start), String(end), ...extra], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env });
  job.child = child;
  let error = "";
  let finished = false;
  const timer = setTimeout(() => {
    error = "timeout";
    child.kill();
  }, TIMEOUT_MS);

  createInterface({ input: child.stdout }).on("line", (line) => {
    if (line.startsWith("EDITORA_PROGRESS ")) job.progress = Math.max(job.progress, Math.min(1, Number(line.slice(17)) || 0));
    else if (line.startsWith("EDITORA_ERROR ")) error = /^[a-z-]{3,30}$/.test(line.slice(14)) ? line.slice(14) : "tool-failed";
    else if (line.startsWith("EDITORA_RESULT ")) {
      try {
        job.result = cleanResult(JSON.parse(line.slice(15)));
        finished = true;
      } catch {
        error = "tool-failed";
      }
    }
  });
  let log = "";
  child.stderr.on("data", (chunk: Buffer) => {
    log = (log + chunk.toString()).slice(-4000); // xato bo'lsa server jurnaliga yoziladi
  });

  child.on("error", () => {
    clearTimeout(timer);
    if (job.state === "running") {
      job.state = "error";
      job.error = "tool-missing";
    }
  });
  child.on("close", () => {
    clearTimeout(timer);
    if (job.state !== "running") return;
    if (finished) {
      job.state = "done";
      job.progress = 1;
    } else {
      job.state = "error";
      job.error = error || "tool-failed";
      if (log) console.error(`[media-tools] ${job.tool}:`, log);
    }
  });
}

async function discard(job: Job) {
  job.state = "cancelled";
  job.child?.kill();
  jobs.delete(job.id);
  await rm(job.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => undefined);
}

async function handle(req: IncomingMessage, res: ServerResponse, path: string, query: URLSearchParams) {
  checkOrigin(req);
  const status = toolStatus();
  if (req.method === "GET" && path === "/status") return send(res, 200, { tools: status });

  if (req.method === "POST" && path === "/jobs") {
    const tool = query.get("tool") as MediaTool;
    if (!(tool in MAX_SECONDS)) throw new ApiError(400, "bad-request");
    const exe = python();
    const ffmpeg = findTool("ffmpeg");
    if (!status[tool] || !exe || !ffmpeg) throw new ApiError(503, "tool-missing");
    const start = number(query, "start", 0, 24 * 3600);
    const end = number(query, "end", 0, 24 * 3600);
    if (end - start < 0.2) throw new ApiError(400, "bad-request");
    if (end - start > MAX_SECONDS[tool]) throw new ApiError(400, "too-long");
    const ext = query.get("ext") ?? "";
    if (!/^[a-z0-9]{2,5}$/.test(ext)) throw new ApiError(400, "bad-request");
    const extra = extraArgs(tool, query);
    if ([...jobs.values()].some((job) => job.state === "running")) throw new ApiError(409, "busy");
    await Promise.all([...jobs.values()].map(discard));
    await rm(ROOT, { recursive: true, force: true }).catch(() => undefined);

    const id = randomUUID();
    const job: Job = { id, tool, dir: join(ROOT, id), state: "running", progress: 0 };
    await mkdir(job.dir, { recursive: true });
    const input = join(job.dir, `input.${ext}`);
    let size = 0;
    const limit = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        size += chunk.length;
        callback(size > MAX_BYTES ? new ApiError(413, "too-large") : null, chunk);
      },
    });
    try {
      await pipeline(req, limit, createWriteStream(input));
      if (size < 1024) throw new ApiError(400, "bad-request");
    } catch (error) {
      await rm(job.dir, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }
    jobs.set(id, job);
    run(job, exe, ffmpeg, input, start, end, extra);
    return send(res, 202, { id });
  }

  const match = /^\/jobs\/([0-9a-f-]{36})(?:\/files\/([a-z]+\.(?:wav|mp4)))?$/.exec(path);
  const job = match ? jobs.get(match[1]) : undefined;
  if (!match || !job) throw new ApiError(404, "not-found");

  if (req.method === "GET" && match[2]) {
    const name = match[2];
    if (job.state !== "done" || !job.result?.files?.includes(name)) throw new ApiError(404, "not-found");
    const file = join(job.dir, name);
    const info = await stat(file).catch(() => null);
    if (!info) throw new ApiError(404, "not-found");
    res.statusCode = 200;
    res.setHeader("content-type", name.endsWith(".mp4") ? "video/mp4" : "audio/wav");
    res.setHeader("content-length", String(info.size));
    res.setHeader("cache-control", "no-store");
    await pipeline(createReadStream(file), res);
    return;
  }
  if (req.method === "GET") {
    return send(res, 200, { state: job.state, progress: job.progress, error: job.error, result: job.state === "done" ? job.result : undefined });
  }
  if (req.method === "DELETE") {
    await discard(job);
    return send(res, 200, {});
  }
  throw new ApiError(404, "not-found");
}

/** `/api/media-tools` ostidagi so'rovlarni qayta ishlaydi. */
export function mediaToolsApi(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");
  handle(req, res, url.pathname, url.searchParams).catch((error: unknown) => {
    if (res.headersSent) return res.destroy();
    const status = error instanceof ApiError ? error.status : 500;
    if (!(error instanceof ApiError)) console.error("[media-tools]", error);
    send(res, status, { error: error instanceof ApiError ? error.message : "media-tools-failed" });
  });
}
