import { useId, type ReactNode } from 'react';

interface ActionButtonProps {
  onClick: () => void;
  /** Why the button can't be used now. It stays focusable so that the reason can be read. */
  reason?: string | null;
  /** Shown in the tooltip when the button works. */
  hint?: string;
  shortcut?: string;
  className?: string;
  label?: string;
  pressed?: boolean;
  /** Takes the focus when the panel around it opens. */
  first?: boolean;
  /** Lets the focus find its way back here once the tool is put away. */
  tool?: string;
  children: ReactNode;
}

export const ActionButton = ({
  onClick,
  reason = null,
  hint,
  shortcut,
  className = 'button',
  label,
  pressed,
  first,
  tool,
  children,
}: ActionButtonProps) => {
  const tipId = useId();
  const tip = reason ?? hint;
  return (
    <span className="tip-anchor">
      <button
        type="button"
        className={className}
        aria-label={label}
        aria-disabled={reason !== null || undefined}
        aria-describedby={tip ? tipId : undefined}
        aria-keyshortcuts={shortcut}
        aria-pressed={pressed}
        data-first={first || undefined}
        data-tool={tool}
        onClick={() => {
          if (reason === null) onClick();
        }}
      >
        {children}
        {shortcut && <kbd aria-hidden="true">{shortcut}</kbd>}
      </button>
      {tip && (
        <span role="tooltip" id={tipId} className={reason ? 'tip tip-reason' : 'tip'}>
          {tip}
        </span>
      )}
    </span>
  );
};
