import { useSyncExternalStore } from "react";

/*
 * AI xizmati bilan aloqa (server/aiApi.ts). OpenAI kaliti brauzerga hech qachon kelmaydi:
 * bu yerda faqat "kalit bor / yo'q" holati ko'rinadi.
 */

export type AgentId = "editor" | "motion";
export type AiUsage = { date: string; requests: number; tokens: number };
export type AiStatus = { configured: boolean; model: string; dailyLimit: number; usage: AiUsage };
export type Fact = { id: string; text: string; at: string };
export type AgentAction = Record<string, unknown>;
export type ChatResult = { reply: string; actions: AgentAction[]; facts: Fact[]; usage: { requests: number; tokens: number; dailyLimit: number } };

export class AiError extends Error {
  readonly status: number;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
  }
}

const BASE = "/api/ai";
const HEADERS = { "x-editora": "1", "content-type": "application/json" };

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(BASE + path, { ...init, headers: { ...HEADERS, ...init.headers } });
  } catch {
    throw new AiError(0, "offline");
  }
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new AiError(response.status, data.error ?? "ai-failed");
  return data;
}

export const aiApi = {
  status: () => call<AiStatus>("/status"),
  saveConfig: (config: { apiKey?: string; model?: string; dailyLimit?: number }) => call<{ configured: boolean }>("/config", { method: "PUT", body: JSON.stringify(config) }),
  removeKey: () => call<object>("/config", { method: "DELETE" }),
  memory: (agent: AgentId) => call<{ facts: Fact[] }>(`/memory/${agent}`),
  forget: (agent: AgentId, id: string) => call<{ facts: Fact[] }>(`/memory/${agent}/${id}`, { method: "DELETE" }),
  clearMemory: (agent: AgentId) => call<{ facts: Fact[] }>(`/memory/${agent}`, { method: "DELETE" }),
  chat: (agent: AgentId, message: string, context: string) => call<ChatResult>(`/chat/${agent}`, { method: "POST", body: JSON.stringify({ message, context }) }),
};

// ---------- Holatni kuzatish (kalit qo'yilganda hamma joy yangilanadi) ----------
let current: AiStatus | null = null;
let loading = false;
const listeners = new Set<() => void>();

function publish(next: AiStatus | null) {
  current = next;
  listeners.forEach((listener) => listener());
}

export async function refreshAiStatus() {
  if (loading) return;
  loading = true;
  try {
    publish(await aiApi.status());
  } catch {
    publish(null);
  } finally {
    loading = false;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1 || current === null) void refreshAiStatus();
  return () => {
    listeners.delete(listener);
  };
}

/** null — hali bilinmaydi yoki server o'chiq. */
export function useAiStatus(): AiStatus | null {
  return useSyncExternalStore(subscribe, () => current);
}
