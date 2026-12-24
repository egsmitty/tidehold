import type { ReactNode } from 'react';
import { Modal } from './Modal.tsx';

/** "Are you sure?" The harmless answer comes first and has the focus, so a stray Enter costs nothing. */
export const Ask = ({
  title,
  children,
  yes,
  no,
  onYes,
  onNo,
}: {
  title: string;
  children: ReactNode;
  yes: string;
  no: string;
  onYes: () => void;
  onNo: () => void;
}) => (
  <Modal title={title} className="ask" closeLabel={null} onClose={onNo}>
    <p>{children}</p>
    <div className="ask-answers">
      <button type="button" className="block block-primary" data-first onClick={onNo}>
        {no}
      </button>
      <button type="button" className="block" onClick={onYes}>
        {yes}
      </button>
    </div>
  </Modal>
);
