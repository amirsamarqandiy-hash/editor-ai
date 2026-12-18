import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx, Icon, Logo, Menu, Modal } from "../design-system";
import { LANGUAGES, useI18n } from "../i18n/i18n-context";
import { findRoute, NAV_GROUPS, ROUTES, type RouteId } from "./routes";
import { useServerStatus } from "../services/useServerStatus";
import { hrefFor } from "./useRoute";
import "./shell.css";

type AppShellProps = {
  current: RouteId;
  children: ReactNode;
};

/**
 * Ilovaning umumiy qobig'i:
 *  - kompyuter: chap tomonda to'liq menyu;
 *  - planshet: faqat ikonali ixcham menyu;
 *  - telefon: yuqorida sarlavha, pastda asosiy menyu va "Yana" varag'i.
 */
export function AppShell({ current, children }: AppShellProps) {
  const { t } = useI18n();
  const [moreOpen, setMoreOpen] = useState(false);
  const server = useServerStatus();
  const mainRef = useRef<HTMLElement>(null);
  const currentRoute = findRoute(current);
  const secondaryRoutes = ROUTES.filter((route) => !route.mobilePrimary);
  const moreActive = secondaryRoutes.some((route) => route.id === current);

  // Sahifa almashganda kontentni boshiga qaytarish
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }, [current]);

  return (
    <div className="shell">
      <a className="shell__skip" href="#main-content">
        {t("nav.main")}
      </a>

      {/* Kompyuter va planshet menyusi */}
      <aside className="shell__sidebar" aria-label={t("nav.main")}>
        <a className="shell__brand" href={hrefFor("home")} aria-label={t("app.name")}>
          <span className="shell__brand-full">
            <Logo />
          </span>
          <span className="shell__brand-compact">
            <Logo compact />
          </span>
        </a>

        <nav className="shell__nav">
          {NAV_GROUPS.map((group) => (
            <div className="shell__group" key={group.id}>
              <p className="shell__group-label">{t(group.labelKey)}</p>
              {ROUTES.filter((route) => route.group === group.id).map((route) => (
                <a
                  key={route.id}
                  href={hrefFor(route.id)}
                  className={cx("shell__link", current === route.id && "is-active")}
                  aria-current={current === route.id ? "page" : undefined}
                  title={t(route.labelKey)}
                >
                  <Icon name={route.icon} size={20} />
                  <span className="shell__link-label">{t(route.labelKey)}</span>
                </a>
              ))}
            </div>
          ))}
        </nav>

        <div className="shell__sidebar-footer">
          <div className="shell__status" title={t(server === "online" ? "shell.onlineDesc" : "shell.offlineDesc")}>
            <span className={cx("shell__status-dot", server === "online" && "is-online")} aria-hidden="true" />
            <span className="shell__status-text">
              <strong>{t(server === "online" ? "shell.online" : "shell.offline")}</strong>
              <small>{t(server === "online" ? "shell.onlineDesc" : "shell.offlineDesc")}</small>
            </span>
          </div>
          <LanguageMenu align="start" side="top" />
        </div>
      </aside>

      {/* Telefon: yuqori panel */}
      <header className="shell__topbar">
        <a href={hrefFor("home")} aria-label={t("app.name")}>
          <Logo compact size={30} />
        </a>
        <h1 className="shell__topbar-title">{t(currentRoute.labelKey)}</h1>
        <LanguageMenu align="end" />
      </header>

      <main className="shell__main" id="main-content" ref={mainRef} tabIndex={-1}>
        {children}
      </main>

      {/* Telefon: pastki menyu */}
      <nav className="shell__bottom-nav" aria-label={t("nav.main")}>
        {ROUTES.filter((route) => route.mobilePrimary).map((route) => (
          <a
            key={route.id}
            href={hrefFor(route.id)}
            className={cx("shell__tab", current === route.id && "is-active")}
            aria-current={current === route.id ? "page" : undefined}
          >
            <Icon name={route.icon} size={22} />
            <span>{t(route.shortLabelKey ?? route.labelKey)}</span>
          </a>
        ))}
        <button
          type="button"
          className={cx("shell__tab", moreActive && "is-active")}
          onClick={() => setMoreOpen(true)}
          aria-haspopup="dialog"
        >
          <Icon name="more" size={22} strokeWidth={3} />
          <span>{t("nav.more")}</span>
        </button>
      </nav>

      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title={t("nav.more")} closeLabel={t("common.close")} size="sm">
        <nav className="shell__more-list">
          {secondaryRoutes.map((route) => (
            <a
              key={route.id}
              href={hrefFor(route.id)}
              className={cx("shell__more-link", current === route.id && "is-active")}
              aria-current={current === route.id ? "page" : undefined}
              onClick={() => setMoreOpen(false)}
            >
              <Icon name={route.icon} size={20} />
              <span>{t(route.labelKey)}</span>
              <Icon name="chevronRight" size={16} className="shell__more-chevron" />
            </a>
          ))}
        </nav>
      </Modal>
    </div>
  );
}

function LanguageMenu({ align, side = "bottom" }: { align: "start" | "end"; side?: "bottom" | "top" }) {
  const { t, language, setLanguage } = useI18n();
  return (
    <Menu
      align={align}
      side={side}
      triggerLabel={`${t("settings.language")}: ${t(`lang.${language}`)}`}
      trigger={
        <span className="shell__lang">
          <Icon name="globe" size={18} />
          <span>{language.toUpperCase()}</span>
        </span>
      }
      items={LANGUAGES.map((code) => ({
        id: code,
        label: t(`lang.${code}`),
        icon: code === language ? "check" : undefined,
        onSelect: () => setLanguage(code),
      }))}
    />
  );
}
