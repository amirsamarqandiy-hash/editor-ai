/*
 * Loyihalar serveri bilan aloqa (server/projectsApi.ts).
 * Server ishlamasa, `offline` xatosi qaytadi — ilova buni tushunarli xabar bilan ko'rsatadi.
 */

export type ProjectType = "video" | "motion";

export type ProjectSummary = { thumbnail?: string; duration?: number; clips?: number };

export type ProjectListItem = {
  id: string;
  type: ProjectType;
  name: string;
  createdAt: string;
  updatedAt: string;
  thumbnail?: string;
  duration?: number;
  clips?: number;
  mediaCount: number;
  bytes: number;
};

export type ProjectFull = ProjectListItem & { data: unknown; media: Record<string, number> };

export type ProjectPayload = { name: string; data: unknown; summary: ProjectSummary; keepMedia?: string[] };

export class ApiFailure extends Error {
  readonly status: number;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
  }
  /** Server umuman javob bermadi (o'chiq yoki yo'l yo'q). */
  get offline() {
    return this.status === 0;
  }
}

const BASE = "/api/projects";
const JSON_HEADERS = { "content-type": "application/json", "x-editora": "1" };

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, { ...init, headers: { ...JSON_HEADERS, ...init.headers } });
  } catch {
    throw new ApiFailure(0, "offline");
  }
  const text = await response.text();
  let body: unknown;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // JSON emas: server o'rniga boshqa narsa javob bergan (masalan, statik sahifa)
    throw new ApiFailure(0, "offline");
  }
  if (!response.ok) {
    const code = typeof body === "object" && body !== null && "error" in body ? String((body as { error: unknown }).error) : "server-error";
    throw new ApiFailure(response.status, code);
  }
  return body as T;
}

export const projectsApi = {
  async status(): Promise<boolean> {
    try {
      const body = await request<{ ok?: boolean }>("/status");
      return body?.ok === true;
    } catch {
      return false;
    }
  },

  async list(): Promise<ProjectListItem[]> {
    const body = await request<{ projects: ProjectListItem[] }>("/");
    return body.projects;
  },

  create(type: ProjectType, payload: ProjectPayload): Promise<{ id: string; updatedAt: string }> {
    return request("/", { method: "POST", body: JSON.stringify({ type, ...payload }) });
  },

  get(id: string): Promise<ProjectFull> {
    return request(`/${id}`);
  },

  update(id: string, payload: ProjectPayload): Promise<{ updatedAt: string }> {
    return request(`/${id}`, { method: "PUT", body: JSON.stringify(payload) });
  },

  rename(id: string, name: string): Promise<{ name: string }> {
    return request(`/${id}`, { method: "PATCH", body: JSON.stringify({ name }) });
  },

  remove(id: string): Promise<unknown> {
    return request(`/${id}`, { method: "DELETE" });
  },

  /** Faylni serverga yuboradi (foiz bilan). Katta videolar uchun XMLHttpRequest ishlatiladi. */
  uploadMedia(id: string, mediaId: string, blob: Blob, onProgress?: (loaded: number) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", `${BASE}/${id}/media/${mediaId}`);
      xhr.setRequestHeader("x-editora", "1");
      xhr.setRequestHeader("content-type", "application/octet-stream");
      xhr.upload.onprogress = (event) => onProgress?.(event.loaded);
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new ApiFailure(xhr.status, "upload-failed")));
      xhr.onerror = () => reject(new ApiFailure(0, "offline"));
      xhr.send(blob);
    });
  },

  async downloadMedia(id: string, mediaId: string): Promise<Blob> {
    let response: Response;
    try {
      response = await fetch(`${BASE}/${id}/media/${mediaId}`);
    } catch {
      throw new ApiFailure(0, "offline");
    }
    if (!response.ok) throw new ApiFailure(response.status, "download-failed");
    return response.blob();
  },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isProjectId = (value: string | null | undefined): value is string => typeof value === "string" && UUID.test(value);
