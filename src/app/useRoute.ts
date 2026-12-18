import { useSyncExternalStore } from "react";
import { ROUTES, type RouteId } from "./routes";

/*
 * Oddiy hash yo'naltirish: manzil #/editor ko'rinishida bo'ladi.
 * Tashqi kutubxonasiz ishlaydi, brauzerning "orqaga" tugmasi ham to'g'ri ishlaydi.
 * Keyinchalik server bo'lganda kerak bo'lsa, haqiqiy router bilan almashtirish oson.
 */
function parse(hash: string): RouteId {
  const id = hash.replace(/^#\/?/, "").split(/[/?]/)[0];
  return (ROUTES.some((route) => route.id === id) ? id : "home") as RouteId;
}

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function useRoute(): RouteId {
  return useSyncExternalStore(subscribe, () => parse(window.location.hash));
}

export function navigate(id: RouteId) {
  const next = `#/${id}`;
  if (window.location.hash !== next) window.location.hash = next;
}

export function hrefFor(id: RouteId, params?: Record<string, string>): string {
  const query = params ? new URLSearchParams(params).toString() : "";
  return `#/${id}${query ? `?${query}` : ""}`;
}

/** Manzildagi qo'shimcha qiymat: #/editor?project=... */
export function getRouteParam(name: string): string | null {
  return new URLSearchParams(window.location.hash.split("?")[1] ?? "").get(name);
}

/** Manzilni sahifani qayta yuklamasdan va "orqaga" tarixini to'ldirmasdan yangilaydi. */
export function setRouteParam(name: string, value: string | null) {
  const [base, query = ""] = window.location.hash.split("?");
  const params = new URLSearchParams(query);
  if (value === null) params.delete(name);
  else params.set(name, value);
  const next = params.toString();
  history.replaceState(null, "", `${window.location.pathname}${window.location.search}${base}${next ? `?${next}` : ""}`);
}
