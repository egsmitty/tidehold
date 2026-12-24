import { useLayoutEffect, useId, useRef, type ReactNode } from 'react';

interface ModalProps {
  title: string;
  onClose: () => void;
  /** null when the content has its own way out. */
  closeLabel?: string | null;
  className?: string;
  /** A few words beside the title. */
  note?: string;
  children: ReactNode;
}

/** A native modal dialog: the browser keeps focus inside and gives it back afterwards. */
export const Modal = ({
  title,
  onClose,
  closeLabel = 'Close',
  className = '',
  note,
  children,
}: ModalProps) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  /** Dragging out of the dialog, to select text for example, must not close it. */
  const pressedOutside = useRef(false);

  // A layout effect, because its cleanup runs while the dialog is still on the page to give focus back.
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    element.querySelector<HTMLElement>('[data-first]')?.focus();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className={`modal ${className}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => {
        pressedOutside.current = event.target === dialog.current;
      }}
      onClick={(event) => {
        if (event.target === dialog.current && pressedOutside.current) onClose();
      }}
    >
      <div className="modal-body">
        <header className="modal-head">
          <h2 id={titleId}>{title}</h2>
          {note && <span className="modal-note">{note}</span>}
          {closeLabel !== null && (
            <button type="button" className="button" onClick={onClose}>
              {closeLabel}
            </button>
          )}
        </header>
        {children}
      </div>
    </dialog>
  );
};
