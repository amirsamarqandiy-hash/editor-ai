import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "../../../design-system";
import { useI18n } from "../../../i18n/i18n-context";
import type { MediaItem, MediaKind } from "../types";
import { probeMedia, ProbeError } from "./probeMedia";
import { validateFile } from "./validateFile";

/*
 * Media kutubxonasi: fayllarni qabul qilish, tekshirish, navbat bilan o'qish, bekor qilish va o'chirish.
 * Fayllar bittadan tekshiriladi — kuchsiz kompyuterni bir vaqtda ko'p ish bilan to'ldirmaslik uchun.
 */

type ReadyCallback = (item: MediaItem) => void;

export function useMediaLibrary() {
  const { t } = useI18n();
  const toast = useToast();
  const [media, setMedia] = useState<MediaItem[]>([]);
  const mediaRef = useRef<MediaItem[]>([]);
  const controllers = useRef(new Map<string, AbortController>());
  const readyCallbacks = useRef(new Map<string, ReadyCallback>());
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    mediaRef.current = media;
  }, [media]);

  // Muharrirdan chiqilganda: tekshiruvlarni to'xtatish va xotiradagi havolalarni bo'shatish
  useEffect(() => {
    const ctrl = controllers.current;
    return () => {
      ctrl.forEach((controller) => controller.abort());
      mediaRef.current.forEach((item) => URL.revokeObjectURL(item.url));
    };
  }, []);

  const patch = useCallback((id: string, changes: Partial<MediaItem>) => {
    setMedia((list) => list.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  }, []);

  const probe = useCallback(
    async (item: MediaItem) => {
      const controller = controllers.current.get(item.id);
      if (!controller || controller.signal.aborted) return;
      try {
        const result = await probeMedia(item.url, item.kind, controller.signal);
        const ready: MediaItem = { ...item, ...result, status: "ready" };
        patch(item.id, { ...result, status: "ready" });
        readyCallbacks.current.get(item.id)?.(ready);
      } catch (error) {
        if (controller.signal.aborted) return;
        patch(item.id, { status: "error", errorKey: error instanceof ProbeError ? error.key : "import.error.unreadable" });
      } finally {
        controllers.current.delete(item.id);
        readyCallbacks.current.delete(item.id);
      }
    },
    [patch],
  );

  /**
   * Fayllarni kutubxonaga qo'shadi. `only` — faqat shu turdagi fayllar qabul qilinadi.
   * `onReady` — har bir fayl muvaffaqiyatli tekshirilgach chaqiriladi.
   */
  const importFiles = useCallback(
    (files: FileList | File[], options: { only?: MediaKind; onReady?: ReadyCallback } = {}) => {
      const list = Array.from(files);
      if (list.length === 0) return;

      const accepted: MediaItem[] = [];
      const rejected: Array<{ name: string; reason: string }> = [];

      for (const file of list) {
        const check = validateFile(file, options.only);
        if (!check.ok) {
          rejected.push({ name: file.name, reason: t(check.errorKey, check.vars) });
          continue;
        }
        accepted.push({
          id: crypto.randomUUID(),
          name: file.name,
          kind: check.kind,
          file,
          url: URL.createObjectURL(file),
          size: file.size,
          status: "processing",
          duration: 0,
        });
      }

      if (rejected.length === 1) {
        toast.show({ title: t("import.rejectedOne", { name: rejected[0].name }), description: rejected[0].reason, tone: "warning", duration: 7000 });
      } else if (rejected.length > 1) {
        toast.show({
          title: t("import.rejectedMany", { n: rejected.length }),
          description: rejected.map((r) => `${r.name}: ${r.reason}`).join(" · "),
          tone: "warning",
          duration: 9000,
        });
      }
      if (accepted.length === 0) return;

      setMedia((old) => [...old, ...accepted]);
      for (const item of accepted) {
        controllers.current.set(item.id, new AbortController());
        if (options.onReady) readyCallbacks.current.set(item.id, options.onReady);
        queue.current = queue.current.then(() => probe(item));
      }
    },
    [probe, t, toast],
  );

  /** Tekshirilayotgan faylni bekor qiladi yoki tayyor faylni kutubxonadan olib tashlaydi. */
  const remove = useCallback((id: string) => {
    controllers.current.get(id)?.abort();
    controllers.current.delete(id);
    readyCallbacks.current.delete(id);
    const item = mediaRef.current.find((m) => m.id === id);
    if (item) URL.revokeObjectURL(item.url);
    setMedia((list) => list.filter((m) => m.id !== id));
  }, []);

  /** Saqlangan loyihadan tayyor fayllarni kutubxonaga qo'yadi (qayta tekshirilmaydi). */
  const restore = useCallback((items: MediaItem[]) => {
    setMedia(items);
  }, []);

  return { media, importFiles, remove, restore };
}
