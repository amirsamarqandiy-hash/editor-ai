import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

type CardProps = HTMLAttributes<HTMLDivElement> & {
  padding?: "none" | "sm" | "md" | "lg";
  interactive?: boolean;
  children: ReactNode;
};

export function Card({ padding = "md", interactive = false, className, children, ...rest }: CardProps) {
  return (
    <div className={cx("ds-card", `ds-card--pad-${padding}`, interactive && "ds-card--interactive", className)} {...rest}>
      {children}
    </div>
  );
}

type CardHeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
};

export function CardHeader({ title, description, actions }: CardHeaderProps) {
  return (
    <div className="ds-card__header">
      <div className="ds-card__titles">
        <h3 className="ds-card__title">{title}</h3>
        {description && <p className="ds-card__desc">{description}</p>}
      </div>
      {actions && <div className="ds-card__actions">{actions}</div>}
    </div>
  );
}
