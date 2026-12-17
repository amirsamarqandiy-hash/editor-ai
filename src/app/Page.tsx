import type { ReactNode } from "react";
import { cx } from "../design-system";

type PageProps = {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  width?: "md" | "lg" | "full";
};

/** Oddiy sahifalar uchun umumiy sarlavha va kenglik. */
export function Page({ title, subtitle, actions, children, width = "lg" }: PageProps) {
  return (
    <div className={cx("page", `page--${width}`)}>
      <header className="page__header">
        <div className="page__titles">
          <h1 className="page__title">{title}</h1>
          {subtitle && <p className="page__subtitle">{subtitle}</p>}
        </div>
        {actions && <div className="page__actions">{actions}</div>}
      </header>
      {children}
    </div>
  );
}
