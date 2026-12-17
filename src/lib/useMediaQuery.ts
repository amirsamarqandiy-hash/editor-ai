import { useSyncExternalStore } from "react";

/** Ekran o'lchami shartiga mos kelishini kuzatadi, masalan useMediaQuery("(max-width: 768px)"). */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
  );
}
