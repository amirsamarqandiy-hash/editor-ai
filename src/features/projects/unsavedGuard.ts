import { useEffect, useSyncExternalStore } from "react";

/*
 * Saqlanmagan ish haqida ogohlantirish.
 * Sahifa (Video Editor yoki Motion Studio) `useUnsavedWork(true)` deb xabar beradi;
 * brauzerni yopish/yangilash va ilova ichidagi boshqa sahifaga o'tish to'xtatiladi (NavigationGuard).
 */

let unsaved = false;
const listeners = new Set<() => void>();

function setUnsaved(next: boolean) {
  if (next === unsaved) return;
  unsaved = next;
  listeners.forEach((listener) => listener());
}

export function useUnsavedWork(flag: boolean) {
  useEffect(() => {
    setUnsaved(flag);
    return () => setUnsaved(false);
  }, [flag]);

  useEffect(() => {
    if (!flag) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [flag]);
}

export function useHasUnsavedWork(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => unsaved,
  );
}
