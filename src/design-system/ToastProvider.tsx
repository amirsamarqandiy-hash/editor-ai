import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icon, type IconName } from "./Icon";
import { IconButton } from "./Button";
import { ToastContext, type ToastApi, type ToastInput, type ToastTone } from "./toast-context";
import { cx } from "./cx";

type ToastItem = Required<Omit<ToastInput, "description">> & { id: string; description?: string };

const toneIcon: Record<ToastTone, IconName> = {
  info: "info",
  success: "check",
  warning: "alert",
  danger: "alert",
};

const MAX_VISIBLE = 4;

export function ToastProvider({ children, closeLabel }: { children: ReactNode; closeLabel: string }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<string, number>());

  const dismiss = useCallback((id: string) => {
    setToasts((list) => list.filter((toast) => toast.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const show = useCallback(
    (input: ToastInput) => {
      const id = crypto.randomUUID();
      const item: ToastItem = {
        id,
        title: input.title,
        description: input.description,
        tone: input.tone ?? "info",
        duration: input.duration ?? 4500,
      };
      setToasts((list) => [...list, item].slice(-MAX_VISIBLE));
      if (item.duration > 0) {
        timers.current.set(
          id,
          window.setTimeout(() => dismiss(id), item.duration),
        );
      }
      return id;
    },
    [dismiss],
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((timer) => window.clearTimeout(timer));
      map.clear();
    };
  }, []);

  const api = useMemo<ToastApi>(() => ({ show, dismiss }), [show, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(
        <div className="ds-toast-region" aria-live="polite" aria-relevant="additions">
          {toasts.map((toast) => (
            <div key={toast.id} className={cx("ds-toast", `ds-toast--${toast.tone}`)} role={toast.tone === "danger" ? "alert" : "status"}>
              <span className="ds-toast__icon">
                <Icon name={toneIcon[toast.tone]} size={18} />
              </span>
              <div className="ds-toast__body">
                <p className="ds-toast__title">{toast.title}</p>
                {toast.description && <p className="ds-toast__desc">{toast.description}</p>}
              </div>
              <IconButton icon="close" label={closeLabel} size="sm" onClick={() => dismiss(toast.id)} />
            </div>
          ))}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}
