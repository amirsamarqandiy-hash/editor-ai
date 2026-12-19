/*
 * Avtomatik subtitr xizmati (Whisper, faqat shu kompyuterda): brauzer tayyorlagan 16 kHz WAV audio qabul qilinadi,
 * lokal Whisper matn va vaqtlarni qaytaradi. Audio internetga chiqmaydi, model oldindan yuklangan bo'ladi.
 *
 * Xavfsizlik: faqat localhost, foydalanuvchi matni buyruqqa tushmaydi (argumentlar ro'yxat shaklida, shell yo'q),
 * fayl nomini server beradi va WAV belgisini tekshiradi, bir vaqtda bitta ish.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createWriteStream, existsSync, readdirSync } from "node:fs";
import { mkdir, open, rm } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ApiError, checkOrigin, send } from "./common.ts";

const ROOT = join(tmpdir(), "editora-subtitles");
const BASE = process.env.EDITORA_DATA_DIR || join(homedir(), "editora-data");
const MODELS_DIR = join(BASE, "whisper-models");
const MAX_WAV_BYTES = 64 * 1024 * 1024; // 16 kHz mono 16-bit: taxminan 33 daqiqa
const TIMEOUT_MS = 40 * 60 * 1000;
const LANGUAGES = new Set(["auto", "uz", "en", "ru", "tr", "ar", "de", "fr", "es"]);

type Word = { start: number; end: number; word: string };
type Segment = { start: number; end: number; text: string; words: Word[] };
type Job = {
  id: string;
  dir: string;
  state: "running" | "done" | "error" | "cancelled";
  progress: number;
  segments?: Segment[];
  language?: string;
  error?: string;
  child?: ChildProcess;
};

const jobs = new Map<string, Job>();

function findPython(): string | null {
  const custom = process.env.WHISPER_PYTHON;
  if (custom && existsSync(custom)) return custom;
  const venv = join(BASE, "whisper-venv");
  const candidates = [join(venv, "Scripts", "python.exe"), join(venv, "bin", "python")];
  return candidates.find((path) => existsSync(path)) ?? null;
}

const scriptPath = () => join(process.cwd(), "tools", "whisper", "transcribe.py");

/** Yuklab olingan modellar (papka nomidan: models--Systran--faster-whisper-<nom>). */
function installedModels(): string[] {
  const found: string[] = [];
  try {
    for (const name of readdirSync(MODELS_DIR)) {
      const match = /^models--Systran--faster-whisper-([a-z.-]+)$/.exec(name);
      if (match) found.push(match[1]);
    }
  } catch {
    return found;
  }
  // Qo'shimcha (masalan, o'zbekchaga moslangan) modellar: custom/<nom>/model.bin
  try {
    for (const name of readdirSync(join(MODELS_DIR, "custom"))) {
      if (/^[a-z0-9.-]{2,20}$/.test(name) && existsSync(join(MODELS_DIR, "custom", name, "model.bin"))) found.push(name);
    }
  } catch {
    // custom papkasi yo'q
  }
  return found;
}

async function isWav(file: string): Promise<boolean> {
  const handle = await open(file, "r");
  try {
    const head = Buffer.alloc(12);
    await handle.read(head, 0, 12, 0);
    return head.toString("latin1", 0, 4) === "RIFF" && head.toString("latin1", 8, 12) === "WAVE";
  } finally {
    await handle.close();
  }
}

function clean(value: unknown): Segment[] {
  if (!Array.isArray(value)) return [];
  const result: Segment[] = [];
  for (const item of value) {
    const { start, end, text, words } = (item ?? {}) as Record<string, unknown>;
    if (typeof start !== "number" || typeof end !== "number" || typeof text !== "string") continue;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || start < 0) continue;
    const line = Array.from(text).filter((ch) => ch.charCodeAt(0) >= 32).join("").trim().slice(0, 500);
    const cleanWords: Word[] = [];
    if (Array.isArray(words)) {
      for (const entry of words.slice(0, 400)) {
        const { start: from, end: to, word } = (entry ?? {}) as Record<string, unknown>;
        if (typeof from !== "number" || typeof to !== "number" || typeof word !== "string" || !Number.isFinite(from) || !Number.isFinite(to) || to <= from || from < 0) continue;
        const clean = Array.from(word).filter((ch) => ch.charCodeAt(0) >= 32).join("").trim().slice(0, 60);
        if (clean) cleanWords.push({ start: from, end: to, word: clean });
      }
    }
    if (line) result.push({ start, end, text: line, words: cleanWords });
  }
  return result;
}

function run(job: Job, python: string, wav: string, language: string, model: string) {
  const child = spawn(python, ["-I", scriptPath(), wav, language, model, MODELS_DIR], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  job.child = child;
  let error = "";
  let finished = false;
  const timer = setTimeout(() => {
    error = "timeout";
    child.kill();
  }, TIMEOUT_MS);

  createInterface({ input: child.stdout }).on("line", (line) => {
    if (line.startsWith("EDITORA_PROGRESS ")) job.progress = Math.max(job.progress, Math.min(1, Number(line.slice(17)) || 0));
    else if (line.startsWith("EDITORA_ERROR ")) error = /^[a-z-]{3,30}$/.test(line.slice(14)) ? line.slice(14) : "whisper-failed";
    else if (line.startsWith("EDITORA_RESULT ")) {
      try {
        const data = JSON.parse(line.slice(15)) as { language?: unknown; segments?: unknown };
        job.segments = clean(data.segments);
        job.language = typeof data.language === "string" && /^[a-z]{2,3}$/.test(data.language) ? data.language : undefined;
        finished = true;
      } catch {
        error = "whisper-failed";
      }
    }
  });
  child.stderr.resume(); // bufer to'lib qolmasligi uchun; matnlar foydalanuvchiga ko'rsatilmaydi

  child.on("error", () => {
    clearTimeout(timer);
    if (job.state === "running") {
      job.state = "error";
      job.error = "whisper-missing";
    }
  });
  child.on("close", () => {
    clearTimeout(timer);
    if (job.state !== "running") return; // bekor qilingan
    if (finished) {
      job.state = "done";
      job.progress = 1;
    } else {
      job.state = "error";
      job.error = error || "whisper-failed";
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
  const python = findPython();
  const ready = Boolean(python && existsSync(scriptPath()));
  const models = installedModels();

  if (req.method === "GET" && path === "/status") return send(res, 200, { ready: ready && models.length > 0, models });

  if (req.method === "POST" && path === "/jobs") {
    if (!ready || !python) throw new ApiError(503, "whisper-missing");
    const language = query.get("language") ?? "auto";
    const model = query.get("model") ?? "base";
    if (!LANGUAGES.has(language) || !/^[a-z0-9.-]{2,20}$/.test(model)) throw new ApiError(400, "bad-request");
    if (!models.includes(model)) throw new ApiError(503, "model-missing");
    if ([...jobs.values()].some((job) => job.state === "running")) throw new ApiError(409, "busy");
    await Promise.all([...jobs.values()].map(discard));
    await rm(ROOT, { recursive: true, force: true }).catch(() => undefined);

    const id = randomUUID();
    const job: Job = { id, dir: join(ROOT, id), state: "running", progress: 0 };
    await mkdir(job.dir, { recursive: true });
    const wav = join(job.dir, "audio.wav");
    let size = 0;
    const limit = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        size += chunk.length;
        callback(size > MAX_WAV_BYTES ? new ApiError(413, "too-large") : null, chunk);
      },
    });
    try {
      await pipeline(req, limit, createWriteStream(wav));
      if (size < 1024 || !(await isWav(wav))) throw new ApiError(400, "bad-audio");
    } catch (error) {
      await rm(job.dir, { recursive: true, force: true }).catch(() => undefined);
      throw error;
    }
    jobs.set(id, job);
    run(job, python, wav, language, model);
    return send(res, 202, { id });
  }

  const match = /^\/jobs\/([0-9a-f-]{36})$/.exec(path);
  const job = match ? jobs.get(match[1]) : undefined;
  if (!match || !job) throw new ApiError(404, "not-found");

  if (req.method === "GET") {
    return send(res, 200, { state: job.state, progress: job.progress, error: job.error, language: job.language, segments: job.state === "done" ? job.segments : undefined });
  }
  if (req.method === "DELETE") {
    await discard(job);
    return send(res, 200, {});
  }
  throw new ApiError(404, "not-found");
}

/** `/api/subtitles` ostidagi so'rovlarni qayta ishlaydi. */
export function subtitleApi(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");
  handle(req, res, url.pathname, url.searchParams).catch((error: unknown) => {
    if (res.headersSent) return res.destroy();
    const status = error instanceof ApiError ? error.status : 500;
    if (!(error instanceof ApiError)) console.error("[subtitles]", error);
    send(res, status, { error: error instanceof ApiError ? error.message : "subtitles-failed" });
  });
}
