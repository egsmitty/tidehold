import { useId, type ReactNode } from 'react';

interface ChoiceProps<T extends string | number> {
  legend: string;
  hideLegend?: boolean;
  className?: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}

/** Radio buttons drawn as one carved bar. */
export const Choice = <T extends string | number>({
  legend,
  hideLegend,
  className = '',
  value,
  options,
  onChange,
}: ChoiceProps<T>) => {
  const name = useId();
  return (
    <fieldset className={`choice ${className}`}>
      <legend className={hideLegend ? 'sr-only' : undefined}>{legend}</legend>
      <div className="choice-bar">
        {options.map((option) => (
          <label key={option.value}>
            <input
              type="radio"
              name={name}
              checked={option.value === value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
};

interface ToggleProps {
  label: ReactNode;
  detail?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export const Toggle = ({ label, detail, checked, onChange }: ToggleProps) => {
  const detailId = useId();
  return (
    <label className="toggle">
      <input
        type="checkbox"
        checked={checked}
        aria-describedby={detail ? detailId : undefined}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="toggle-mark" aria-hidden="true" />
      <span className="toggle-text">
        <span className="toggle-label">{label}</span>
        {detail && (
          <span id={detailId} className="toggle-detail">
            {detail}
          </span>
        )}
      </span>
    </label>
  );
};

interface StepperProps {
  /** Spoken name of what is counted, such as "wheat to give". */
  label: string;
  value: number;
  min?: number;
  max: number;
  onChange: (value: number) => void;
}

export const Stepper = ({ label, value, min = 0, max, onChange }: StepperProps) => (
  <span className="stepper" role="group" aria-label={label}>
    <button
      type="button"
      aria-label={`Less ${label}`}
      aria-disabled={value <= min || undefined}
      onClick={() => value > min && onChange(value - 1)}
    >
      <svg viewBox="0 0 12 12" aria-hidden="true">
        <path d="M2 6h8" />
      </svg>
    </button>
    <output className={value > 0 ? 'has-value' : undefined}>{value}</output>
    <button
      type="button"
      aria-label={`More ${label}`}
      aria-disabled={value >= max || undefined}
      onClick={() => value < max && onChange(value + 1)}
    >
      <svg viewBox="0 0 12 12" aria-hidden="true">
        <path d="M2 6h8M6 2v8" />
      </svg>
    </button>
  </span>
);
