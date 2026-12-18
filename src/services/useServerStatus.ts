import { useSyncExternalStore } from "react";
import { projectsApi } from "./projectsApi";

/*
 * Server ulanganmi? Kimdir kuzatayotgan paytdagina har 10 soniyada tekshiradi.
 * Saqlash muvaffaqiyatsiz bo'lsa, `reportServerOffline()` holatni darhol yangilaydi.
 */

export type ServerStatus = "checking" | "online" | "offline";

let status: ServerStatus = "checking";
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;

function setStatus(next: ServerStatus) {
  if (next === status) return;
  status = next;
  listeners.forEach((listener) => listener());
}

async function check() {
  setStatus((await projectsApi.status()) ? "online" : "offline");
}

export function reportServerOffline() {
  setStatus("offline");
}

export function reportServerOnline() {
  setStatus("online");
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    void check();
    timer = setInterval(() => void check(), 10_000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
    }
  };
}

export function useServerStatus(): ServerStatus {
  return useSyncExternalStore(subscribe, () => status);
}
