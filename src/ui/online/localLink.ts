import type { Link } from './protocol.ts';

/** Two ends of a connection inside one page, for the host's own seat and for tests. */
export const localLink = <A, B>(): [Link<A, B>, Link<B, A>] => {
  const end = <In>() => {
    const waiting: In[] = [];
    let onMessage: ((message: In) => void) | null = null;
    let onClose: (() => void) | null = null;
    let closed = false;
    return {
      deliver(message: In) {
        // A copy, sent a moment later, as if it had crossed a network.
        const copy = structuredClone(message);
        queueMicrotask(() => {
          if (closed) return;
          if (onMessage) onMessage(copy);
          else waiting.push(copy);
        });
      },
      shut() {
        if (closed) return;
        closed = true;
        onClose?.();
      },
      listen(message: (message: In) => void, close: () => void) {
        onMessage = message;
        onClose = close;
        waiting.splice(0).forEach(message);
      },
    };
  };
  const [a, b] = [end<B>(), end<A>()];
  const close = () => {
    a.shut();
    b.shut();
  };
  return [
    { send: b.deliver, listen: a.listen, close },
    { send: a.deliver, listen: b.listen, close },
  ];
};
