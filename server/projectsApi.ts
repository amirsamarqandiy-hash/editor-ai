/*
 * Loyihalar xizmati (7-bosqich): loyihalarni va ularning fayllarini shu kompyuterda saqlaydi.
 *
 * Papka tuzilishi (kod papkasidan tashqarida, Git'ga tushmaydi):
 *   <EDITORA_DATA_DIR yoki ~/editora-data>/projects/<id>/project.json
 *   <EDITORA_DATA_DIR yoki ~/editora-data>/projects/<id>/media/<mediaId>
 *
 * Xavfsizlik:
 * - faqat localhost va shu sahifadan kelgan so'rovlar (common.ts);
 * - id'lar qat'iy tekshiriladi, fayl yo'li foydalanuvchi matnidan hosil bo'lmaydi;
 * - JSON hajmi va fayl hajmi cheklangan; yozish avval vaqtinchalik faylga, keyin almashtiriladi.
 */
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { ApiError, checkOrigin, readJson, send } from "./common.ts";

const DATA_DIR = process.env.EDITORA_DATA_DIR || join(homedir(), "editora-data");
const ROOT = join(DATA_DIR, "projects");
const MAX_PROJECTS = 500;
const MAX_JSON_BYTES = 4 * 1024 * 1024;
const MAX_MEDIA_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_MEDIA_PER_PROJECT = 60;
const TYPES = ["video", "motion"] as const;
type ProjectType = (typeof TYPES)[number];

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MEDIA_ID = /^[A-Za-z0-9-]{1,64}$/;

type Summary = { thumbnail?: string; duration?: number; clips?: number };
type Stored = {
  id: string;
  type: ProjectType;
  name: string;
  createdAt: string;
  updatedAt: string;
  summary: Summary;
  /** Shu loyihaga tegishli fayllar (id → bayt). */
  media: Record<string, number>;
  data: Record<string, unknown>;
};

const dirOf = (id: string) => join(ROOT, id);
const fileOf = (id: string) => join(dirOf(id), "project.json");
const mediaDir = (id: string) => join(dirOf(id), "media");

// ---------- Tekshiruv ----------
function projectId(value: string | undefined): string {
  if (!value || !ID.test(value)) throw new ApiError(404, "not-found");
  return value;
}

function mediaId(value: string | undefined): string {
  if (!value || !MEDIA_ID.test(value)) throw new ApiError(400, "bad-request");
  return value;
}

function cleanName(value: unknown): string {
  if (typeof value !== "string") throw new ApiError(400, "bad-request");
  // Boshqaruv belgilari (kod < 32) bo'sh joyga almashtiriladi
  return Array.from(value, (char) => (char.charCodeAt(0) < 32 ? " " : char)).join("").trim().slice(0, 80);
}

function cleanSummary(value: unknown): Summary {
  if (typeof value !== "object" || value === null) return {};
  const raw = value as Record<string, unknown>;
  const summary: Summary = {};
  // Kichik rasm faqat JPEG/PNG/WebP data URL bo'lishi va kichik bo'lishi shart
  if (typeof raw.thumbnail === "string" && raw.thumbnail.length < 200_000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(raw.thumbnail)) summary.thumbnail = raw.thumbnail;
  if (typeof raw.duration === "number" && Number.isFinite(raw.duration) && raw.duration >= 0 && raw.duration < 86400) summary.duration = raw.duration;
  if (typeof raw.clips === "number" && Number.isInteger(raw.clips) && raw.clips >= 0 && raw.clips < 10000) summary.clips = raw.clips;
  return summary;
}

function cleanData(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new ApiError(400, "bad-request");
  return value as Record<string, unknown>;
}

// ---------- Saqlash ----------
async function load(id: string): Promise<Stored> {
  try {
    const stored = JSON.parse(await readFile(fileOf(id), "utf8")) as Stored;
    if (stored.id !== id) throw new Error("id");
    return stored;
  } catch {
    throw new ApiError(404, "not-found");
  }
}

async function save(stored: Stored) {
  await mkdir(mediaDir(stored.id), { recursive: true });
  const target = fileOf(stored.id);
  const temp = `${target}.${randomUUID()}.tmp`;
  await writeFile(temp, JSON.stringify(stored), "utf8");
  await rename(temp, target);
}

async function listAll(): Promise<Stored[]> {
  const entries = await readdir(ROOT, { withFileTypes: true }).catch(() => []);
  const result: Stored[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !ID.test(entry.name)) continue;
    try {
      result.push(await load(entry.name));
    } catch {
      // buzilgan loyiha ro'yxatni buzmasin
    }
  }
  return result.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function toListItem(stored: Stored) {
  return {
    id: stored.id,
    type: stored.type,
    name: stored.name,
    updatedAt: stored.updatedAt,
    createdAt: stored.createdAt,
    thumbnail: stored.summary.thumbnail,
    duration: stored.summary.duration,
    clips: stored.summary.clips,
    mediaCount: Object.keys(stored.media).length,
    bytes: Object.values(stored.media).reduce((sum, size) => sum + size, 0),
  };
}

/** Loyihaga kirmagan (eskirgan) fayllarni o'chiradi. */
async function pruneMedia(stored: Stored, keep: Set<string>) {
  for (const id of Object.keys(stored.media)) {
    if (keep.has(id)) continue;
    await rm(join(mediaDir(stored.id), id), { force: true });
    delete stored.media[id];
  }
}

// ---------- HTTP ----------
async function handle(req: IncomingMessage, res: ServerResponse, path: string) {
  checkOrigin(req);
  const method = req.method ?? "GET";

  if (method === "GET" && path === "/status") return send(res, 200, { ok: true });

  if (method === "GET" && (path === "/" || path === "")) {
    return send(res, 200, { projects: (await listAll()).map(toListItem) });
  }

  if (method === "POST" && (path === "/" || path === "")) {
    const body = await readJson(req, MAX_JSON_BYTES);
    const type = TYPES.find((value) => value === body.type);
    if (!type) throw new ApiError(400, "bad-request");
    if ((await listAll()).length >= MAX_PROJECTS) throw new ApiError(409, "too-many");
    const now = new Date().toISOString();
    const stored: Stored = {
      id: randomUUID(),
      type,
      name: cleanName(body.name ?? ""),
      createdAt: now,
      updatedAt: now,
      summary: cleanSummary(body.summary),
      media: {},
      data: cleanData(body.data ?? {}),
    };
    await save(stored);
    return send(res, 201, { id: stored.id, updatedAt: stored.updatedAt });
  }

  const match = /^\/([^/]+)(?:\/media\/([^/]+))?$/.exec(path);
  if (!match) throw new ApiError(404, "not-found");
  const id = projectId(match[1]);
  const mid = match[2];

  if (!mid) {
    if (method === "GET") {
      const stored = await load(id);
      return send(res, 200, { ...toListItem(stored), data: stored.data, media: stored.media });
    }
    if (method === "PUT") {
      const stored = await load(id);
      const body = await readJson(req, MAX_JSON_BYTES);
      stored.name = cleanName(body.name ?? stored.name);
      stored.data = cleanData(body.data ?? stored.data);
      stored.summary = cleanSummary(body.summary);
      // Loyiha ishlatadigan fayllar ro'yxati: qolganlari o'chiriladi
      if (Array.isArray(body.keepMedia)) {
        const keep = new Set<string>(body.keepMedia.filter((value): value is string => typeof value === "string" && MEDIA_ID.test(value)));
        await pruneMedia(stored, keep);
      }
      stored.updatedAt = new Date().toISOString();
      await save(stored);
      return send(res, 200, { updatedAt: stored.updatedAt });
    }
    if (method === "PATCH") {
      // Faqat nomni o'zgartirish ("Loyihalarim" sahifasidan)
      const stored = await load(id);
      const body = await readJson(req, 4096);
      stored.name = cleanName(body.name);
      await save(stored);
      return send(res, 200, { name: stored.name });
    }
    if (method === "DELETE") {
      await load(id);
      await rm(dirOf(id), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      return send(res, 200, {});
    }
    throw new ApiError(405, "bad-request");
  }

  const mediaPath = join(mediaDir(id), mediaId(mid));

  if (method === "PUT") {
    const stored = await load(id);
    if (!(mid in stored.media) && Object.keys(stored.media).length >= MAX_MEDIA_PER_PROJECT) throw new ApiError(409, "too-many");
    await mkdir(mediaDir(id), { recursive: true });
    const temp = `${mediaPath}.${randomUUID()}.tmp`;
    let size = 0;
    const limit = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        size += chunk.length;
        callback(size > MAX_MEDIA_BYTES ? new ApiError(413, "too-large") : null, chunk);
      },
    });
    try {
      await pipeline(req, limit, createWriteStream(temp));
      await rename(temp, mediaPath);
    } catch (error) {
      await rm(temp, { force: true });
      throw error;
    }
    // Ro'yxat eng so'nggi holatdan olinadi (yuklash paytida boshqa o'zgarish bo'lishi mumkin)
    const fresh = await load(id);
    fresh.media[mid] = size;
    await save(fresh);
    return send(res, 200, { size });
  }

  if (method === "GET") {
    const info = await stat(mediaPath).catch(() => null);
    if (!info?.isFile()) throw new ApiError(404, "not-found");
    res.statusCode = 200;
    res.setHeader("content-type", "application/octet-stream");
    res.setHeader("content-length", String(info.size));
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("cache-control", "no-store");
    await pipeline(createReadStream(mediaPath), res);
    return;
  }

  if (method === "DELETE") {
    const stored = await load(id);
    await rm(mediaPath, { force: true });
    delete stored.media[mid];
    await save(stored);
    return send(res, 200, {});
  }

  throw new ApiError(405, "bad-request");
}

/** `/api/projects` ostidagi so'rovlarni qayta ishlaydi (yo'l shu prefiks olib tashlangan holda keladi). */
export function projectsApi(req: IncomingMessage, res: ServerResponse) {
  const path = (req.url ?? "/").split("?")[0];
  handle(req, res, path).catch((error: unknown) => {
    if (res.headersSent) return res.destroy();
    const status = error instanceof ApiError ? error.status : 500;
    if (!(error instanceof ApiError)) console.error("[loyihalar]", error instanceof Error ? error.message : error);
    send(res, status, { error: error instanceof ApiError ? error.message : "server-error" });
  });
}
