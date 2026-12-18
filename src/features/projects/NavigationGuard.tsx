import { useEffect, useState } from "react";
import { Button, Modal } from "../../design-system";
import { useI18n } from "../../i18n/i18n-context";
import { useHasUnsavedWork } from "./unsavedGuard";

/*
 * Saqlanmagan ish bo'lsa, ilova ichidagi boshqa sahifaga o'tishdan oldin so'raydi.
 * Brauzerni yopish va yangilashni brauzerning o'zi so'raydi (unsavedGuard.ts).
 */

const routeOf = (href: string) => href.replace(/^#\/?/, "").split(/[/?]/)[0];

export function NavigationGuard() {
  const { t } = useI18n();
  const unsaved = useHasUnsavedWork();
  const [pending, setPending] = useState<string | null>(null);

  useEffect(() => {
    if (!unsaved) return;
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest("a[href^='#/']") : null;
      const href = anchor?.getAttribute("href");
      if (!href) return;
      // Shu sahifaning o'ziga havola: hech narsa yo'qolmaydi
      if (routeOf(href) === routeOf(window.location.hash)) return;
      event.preventDefault();
      setPending(href);
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [unsaved]);

  // Ish saqlangan bo'lsa (yoki sahifa yopilsa), eski so'rov qolib ketmasin
  const open = pending !== null && unsaved;

  return (
    <Modal
      open={open}
      onClose={() => setPending(null)}
      title={t("guard.title")}
      description={t("guard.text")}
      closeLabel={t("common.close")}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={() => setPending(null)}>
            {t("guard.stay")}
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              const href = pending;
              setPending(null);
              if (href) window.location.hash = href;
            }}
          >
            {t("guard.leave")}
          </Button>
        </>
      }
    />
  );
}
