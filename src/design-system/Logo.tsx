import { useId } from "react";

/** EDITORA AI belgisi va nomi. `compact` bo'lsa, faqat belgi. */
export function Logo({ compact = false, size = 34 }: { compact?: boolean; size?: number }) {
  const gradientId = useId();
  return (
    <span className="ds-logo">
      <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#e8414d" />
            <stop offset="0.55" stopColor="#c1121f" />
            <stop offset="1" stopColor="#7d0a13" />
          </linearGradient>
        </defs>
        <rect width="40" height="40" rx="11" fill={`url(#${gradientId})`} />
        <path d="M13 11h14M13 20h10M13 29h14M13 11v18" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" />
      </svg>
      {!compact && (
        <span className="ds-logo__text">
          EDITORA<span className="ds-logo__ai"> AI</span>
        </span>
      )}
    </span>
  );
}
