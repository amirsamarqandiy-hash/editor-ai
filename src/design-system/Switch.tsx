import { useId } from "react";

type SwitchProps = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
};

export function Switch({ checked, onChange, label, description, disabled }: SwitchProps) {
  const id = useId();
  return (
    <div className="ds-switch-row">
      <div className="ds-switch-row__text">
        <label htmlFor={id} className="ds-switch-row__label">
          {label}
        </label>
        {description && <p className="ds-switch-row__desc">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        className="ds-switch"
        onClick={() => onChange(!checked)}
      >
        <span className="ds-switch__thumb" />
      </button>
    </div>
  );
}
