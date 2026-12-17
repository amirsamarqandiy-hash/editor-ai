import { cx } from "./cx";

type SpinnerProps = {
  size?: number;
  /** Berilsa, ekran o'quvchilariga aytiladi. */
  label?: string;
  className?: string;
};

export function Spinner({ size = 18, label, className }: SpinnerProps) {
  return (
    <span
      className={cx("ds-spinner", className)}
      style={{ width: size, height: size }}
      role={label ? "status" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}

type LoadingStateProps = {
  title: string;
  description?: string;
};

/** Butun blok yuklanayotganda ko'rsatiladi. */
export function LoadingState({ title, description }: LoadingStateProps) {
  return (
    <div className="ds-state" role="status" aria-live="polite">
      <Spinner size={28} />
      <p className="ds-state__title">{title}</p>
      {description && <p className="ds-state__text">{description}</p>}
    </div>
  );
}

/** Kontent joyida yuklanish skeleti. */
export function Skeleton({ width = "100%", height = 14 }: { width?: number | string; height?: number | string }) {
  return <span className="ds-skeleton" style={{ width, height }} aria-hidden="true" />;
}
