import { useCallback, useEffect, useRef, useState } from "react";
import type { TranslationKey } from "../../../i18n/uz";
import type { AssetSlot, ImageAsset } from "../types";

/*
 * Logo va mahsulot rasmlarini yuklash. Rasm faqat shu brauzerda ochiladi, serverga yuborilmaydi.
 * Rasm haqiqatan o'qilmaguncha "yuklandi" deb ko'rsatilmaydi.
 */

export const IMAGE_ACCEPT = "image/png,image/jpeg,image/webp,image/svg+xml,.png,.jpg,.jpeg,.webp,.svg";
const ALLOWED_EXT = ["png", "jpg", "jpeg", "webp", "svg"];
export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;

type SlotState = { asset?: ImageAsset; loading: boolean; errorKey?: TranslationKey };
type State = Record<AssetSlot, SlotState>;

const EMPTY: State = { logo: { loading: false }, product: { loading: false } };

export function validateImage(file: File): TranslationKey | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!ALLOWED_EXT.includes(ext)) return "motion.asset.errorFormat";
  if (file.size === 0) return "motion.asset.errorEmpty";
  if (file.size > IMAGE_MAX_BYTES) return "motion.asset.errorSize";
  return null;
}

async function readImage(file: File): Promise<ImageAsset> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    await image.decode();
    return { name: file.name, size: file.size, url, image, width: image.naturalWidth, height: image.naturalHeight };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

export function useImageAssets() {
  const [state, setState] = useState<State>(EMPTY);
  const urls = useRef(new Set<string>());
  const requestIds = useRef<Record<AssetSlot, number>>({ logo: 0, product: 0 });

  const releaseUrl = (url?: string) => {
    if (!url) return;
    URL.revokeObjectURL(url);
    urls.current.delete(url);
  };

  const setFile = useCallback(async (slot: AssetSlot, file: File) => {
    const invalid = validateImage(file);
    if (invalid) {
      setState((prev) => ({ ...prev, [slot]: { ...prev[slot], loading: false, errorKey: invalid } }));
      return;
    }
    const requestId = ++requestIds.current[slot];
    setState((prev) => ({ ...prev, [slot]: { ...prev[slot], loading: true, errorKey: undefined } }));
    try {
      const asset = await readImage(file);
      if (requestId !== requestIds.current[slot]) {
        URL.revokeObjectURL(asset.url);
        return;
      }
      urls.current.add(asset.url);
      setState((prev) => {
        releaseUrl(prev[slot].asset?.url);
        return { ...prev, [slot]: { asset, loading: false } };
      });
    } catch {
      if (requestId !== requestIds.current[slot]) return;
      setState((prev) => ({ ...prev, [slot]: { ...prev[slot], loading: false, errorKey: "motion.asset.errorUnreadable" } }));
    }
  }, []);

  const clear = useCallback((slot: AssetSlot) => {
    requestIds.current[slot] += 1;
    setState((prev) => {
      releaseUrl(prev[slot].asset?.url);
      return { ...prev, [slot]: { loading: false } };
    });
  }, []);

  useEffect(() => {
    const owned = urls.current;
    return () => {
      owned.forEach((url) => URL.revokeObjectURL(url));
      owned.clear();
    };
  }, []);

  return { state, setFile, clear };
}
