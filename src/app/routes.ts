import type { IconName } from "../design-system";
import type { TranslationKey } from "../i18n/uz";

export type RouteId = "home" | "editor" | "motion" | "motion2d" | "projects" | "templates" | "billing" | "settings" | "account" | "design";

export type NavGroup = "workspace" | "library" | "system";

export type RouteDef = {
  id: RouteId;
  labelKey: TranslationKey;
  /** Telefonning pastki menyusi uchun qisqa nom. */
  shortLabelKey?: TranslationKey;
  icon: IconName;
  /** Kompyuter menyusidagi guruh. Yo'q bo'lsa, menyuda ko'rinmaydi. */
  group?: NavGroup;
  /** Telefonning pastki menyusida ko'rinadi (qolganlari "Yana" ichida). */
  mobilePrimary?: boolean;
};

export const ROUTES: RouteDef[] = [
  { id: "home", labelKey: "nav.home", icon: "home", group: "workspace", mobilePrimary: true },
  { id: "editor", labelKey: "nav.editor", shortLabelKey: "nav.editorShort", icon: "film", group: "workspace", mobilePrimary: true },
  { id: "motion", labelKey: "nav.motion", shortLabelKey: "nav.motionShort", icon: "cube", group: "workspace", mobilePrimary: true },
  { id: "motion2d", labelKey: "nav.motion2d", shortLabelKey: "nav.motion2dShort", icon: "sparkles", group: "workspace" },
  { id: "projects", labelKey: "nav.projects", shortLabelKey: "nav.projectsShort", icon: "folder", group: "library", mobilePrimary: true },
  { id: "templates", labelKey: "nav.templates", icon: "template", group: "library" },
  { id: "billing", labelKey: "nav.billing", icon: "coins", group: "system" },
  { id: "settings", labelKey: "nav.settings", icon: "settings", group: "system" },
  { id: "account", labelKey: "nav.account", icon: "user", group: "system" },
  { id: "design", labelKey: "nav.design", icon: "palette" },
];

export const NAV_GROUPS: Array<{ id: NavGroup; labelKey: TranslationKey }> = [
  { id: "workspace", labelKey: "nav.workspace" },
  { id: "library", labelKey: "nav.library" },
  { id: "system", labelKey: "nav.system" },
];

export function findRoute(id: RouteId): RouteDef {
  return ROUTES.find((route) => route.id === id) ?? ROUTES[0];
}
