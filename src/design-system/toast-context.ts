import { createContext, useContext } from "react";

export type ToastTone = "info" | "success" | "warning" | "danger";

export type ToastInput = {
  title: string;
  description?: string;
  tone?: ToastTone;
  /** Millisekund. 0 bo'lsa, foydalanuvchi o'zi yopmaguncha qoladi. */
  duration?: number;
};

export type ToastApi = {
  show: (toast: ToastInput) => string;
  dismiss: (id: string) => void;
};

export const ToastContext = createContext<ToastApi | null>(null);

/** Bildirishnoma ko'rsatish uchun hook. ToastProvider ichida ishlatiladi. */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast() ToastProvider ichida ishlatilishi kerak");
  return api;
}
