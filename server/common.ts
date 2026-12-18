/*
 * Server uchun umumiy yordamchilar: xato turi, javob yuborish, JSON o'qish va manzilni tekshirish.
 * 7-bosqichdagi loyihalar xizmati shuni ishlatadi.
 */
import type { IncomingMessage, ServerResponse } from "node:http";

export class ApiError extends Error {
  status: number;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
  }
}

export function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-content-type-options", "nosniff");
  res.end(JSON.stringify(body));
}

export async function readJson(req: IncomingMessage, maxBytes: number): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > maxBytes) throw new ApiError(413, "too-large");
    chunks.push(chunk as Buffer);
  }
  try {
    const data: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (typeof data !== "object" || data === null || Array.isArray(data)) throw new Error();
    return data as Record<string, unknown>;
  } catch {
    throw new ApiError(400, "bad-request");
  }
}

/** Faqat localhost va shu sahifadan kelgan so'rovlar qabul qilinadi. */
export function checkOrigin(req: IncomingMessage) {
  const host = req.headers.host ?? "";
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host)) throw new ApiError(403, "forbidden");
  const origin = req.headers.origin;
  if (origin && origin !== `http://${host}`) throw new ApiError(403, "forbidden");
  // Maxsus sarlavha boshqa saytlarning oddiy so'rovlarini to'sadi
  if (req.method !== "GET" && req.headers["x-editora"] !== "1") throw new ApiError(403, "forbidden");
}
