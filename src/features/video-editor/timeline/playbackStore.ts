import { useSyncExternalStore } from "react";

/*
 * Ijro holati (joriy vaqt va play/pause) uchun kichik ombor.
 * Vaqt soniyasiga 60 marta o'zgaradi — shuning uchun butun sahifani emas,
 * faqat unga obuna bo'lgan joylarni (playhead, vaqt yozuvi) yangilaymiz.
 * Bu kuchsiz kompyuterlarda ham silliq ishlashi uchun muhim.
 */

export type PlaybackStore = {
  getTime: () => number;
  setTime: (time: number) => void;
  isPlaying: () => boolean;
  setPlaying: (playing: boolean) => void;
  subscribe: (listener: () => void) => () => void;
};

export function createPlaybackStore(): PlaybackStore {
  let time = 0;
  let playing = false;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((listener) => listener());

  return {
    getTime: () => time,
    setTime: (next) => {
      const safe = Math.max(0, next);
      if (safe === time) return;
      time = safe;
      emit();
    },
    isPlaying: () => playing,
    setPlaying: (next) => {
      if (next === playing) return;
      playing = next;
      emit();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function usePlaybackTime(store: PlaybackStore): number {
  return useSyncExternalStore(store.subscribe, store.getTime);
}

export function usePlaying(store: PlaybackStore): boolean {
  return useSyncExternalStore(store.subscribe, store.isPlaying);
}
