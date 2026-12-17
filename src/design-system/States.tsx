import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";
import { cx } from "./cx";

type StateProps = {
  icon?: IconName;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
};

/** Bo'sh holat: hali ma'lumot yo'q. */
export function EmptyState({ icon = "folder", title, description, action, compact }: StateProps) {
  return (
    <div className={cx("ds-state", compact && "ds-state--compact")}>
      <span className="ds-state__icon">
        <Icon name={icon} size={compact ? 22 : 28} />
      </span>
      <p className="ds-state__title">{title}</p>
      {description && <p className="ds-state__text">{description}</p>}
      {action && <div className="ds-state__action">{action}</div>}
    </div>
  );
}

/** Xatolik holati: nima bo'lgani va nima qilish kerakligi. */
export function ErrorState({ icon = "alert", title, description, action, compact }: StateProps) {
  return (
    <div className={cx("ds-state", "ds-state--error", compact && "ds-state--compact")} role="alert">
      <span className="ds-state__icon">
        <Icon name={icon} size={compact ? 22 : 28} />
      </span>
      <p className="ds-state__title">{title}</p>
      {description && <p className="ds-state__text">{description}</p>}
      {action && <div className="ds-state__action">{action}</div>}
    </div>
  );
}

type NoticeProps = {
  tone?: "info" | "warning" | "danger" | "success";
  title?: string;
  children: ReactNode;
};

/** Sahifa ichidagi ogohlantirish yoki ma'lumot bloki. */
export function Notice({ tone = "info", title, children }: NoticeProps) {
  const icon: IconName = tone === "success" ? "check" : tone === "info" ? "info" : "alert";
  return (
    <div className={cx("ds-notice", `ds-notice--${tone}`)} role={tone === "danger" ? "alert" : "note"}>
      <Icon name={icon} size={18} />
      <div>
        {title && <p className="ds-notice__title">{title}</p>}
        <div className="ds-notice__text">{children}</div>
      </div>
    </div>
  );
}
