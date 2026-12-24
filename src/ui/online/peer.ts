import type { DataConnection, Peer, PeerOptions } from 'peerjs';
import type { HostLink } from './host.ts';
import type { PlayerLink } from './client.ts';
import type { Link } from './protocol.ts';

/*
 * Connects players directly to the host (WebRTC). A public meeting service, run by the PeerJS
 * project, only tells two computers where to find each other. It sees the room code and their
 * network addresses. Names and moves go straight between the players, encrypted.
 */

/** Keeps these rooms apart from everything else that uses the same service. */
const PREFIX = 'tidehold-room-';
const CONNECT_MS = 15_000;
/** A line that has been silent for this long is dead, even if nobody hung up. */
const SILENT_MS = 25_000;
const PING_MS = 5000;

/** Another meeting service, as "host:port". For tests, and for anyone who wants to run their own. */
const SERVICE_KEY = 'tidehold.meeting';

const options = (): PeerOptions => {
  const own = localStorage.getItem(SERVICE_KEY);
  if (!own) return {};
  const { hostname, port } = new URL(`http://${own}`);
  const local = hostname === 'localhost';
  return {
    host: hostname,
    port: Number(port) || 443,
    path: '/',
    secure: !local,
    ...(local && { config: { iceServers: [] } }),
  };
};

const linkOver = <Out, In extends { type: string }>(line: DataConnection): Link<Out, In> => {
  let waiting: In[] | null = [];
  let onMessage: (message: In) => void = (message) => waiting?.push(message);
  let onClose = () => undefined as void;
  let heard = performance.now();
  let closed = false;
  const shut = () => {
    if (closed) return;
    closed = true;
    clearInterval(pulse);
    removeEventListener('pagehide', shut);
    line.close();
    onClose();
  };
  const pulse = setInterval(() => {
    if (performance.now() - heard > SILENT_MS) shut();
    else if (line.open) void line.send('{"type":"ping"}');
  }, PING_MS);
  // Lets the other side know at once, instead of after a silence.
  addEventListener('pagehide', shut);
  line.on('data', (data) => {
    heard = performance.now();
    if (typeof data !== 'string') return;
    let message: In;
    try {
      message = JSON.parse(data) as In;
    } catch {
      return;
    }
    if (typeof message?.type === 'string' && message.type !== 'ping') onMessage(message);
  });
  line.on('close', shut);
  line.on('error', shut);
  return {
    send: (message) => {
      if (!closed) void line.send(JSON.stringify(message));
    },
    listen: (message, close) => {
      onMessage = message;
      onClose = close;
      const early = waiting ?? [];
      waiting = null;
      early.forEach(message);
      if (closed) close();
    },
    close: shut,
  };
};

const withTimeout = <T>(promise: Promise<T>, message: string, giveUp: () => void): Promise<T> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      giveUp();
      reject(new Error(message));
    }, CONNECT_MS);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });

const NO_SERVICE = 'The meeting service cannot be reached. Check your internet connection.';

export type OpenResult = { close: () => void } | 'taken';

/** Lets players find this computer under `code`. */
export const openRoom = async (
  code: string,
  onPlayer: (link: HostLink) => void,
): Promise<OpenResult> => {
  const { Peer } = await import('peerjs');
  const peer: Peer = new Peer(PREFIX + code, options());
  let closed = false;
  peer.on('connection', (line) => {
    line.on('open', () => onPlayer(linkOver(line)));
  });
  // Losing the service doesn't touch players who are connected, but new ones need it.
  peer.on('disconnected', () => {
    setTimeout(() => {
      if (!closed && !peer.destroyed) peer.reconnect();
    }, 2000);
  });
  const opened = new Promise<OpenResult>((resolve, reject) => {
    peer.on('open', () =>
      resolve({
        close: () => {
          closed = true;
          peer.destroy();
        },
      }),
    );
    peer.on('error', (error) => {
      if (error.type === 'unavailable-id') {
        closed = true;
        peer.destroy();
        resolve('taken');
      } else reject(new Error(NO_SERVICE));
    });
  });
  return withTimeout(opened, NO_SERVICE, () => {
    closed = true;
    peer.destroy();
  });
};

/** Connects to the host of the room with this code. */
export const joinRoom = async (code: string): Promise<PlayerLink> => {
  const { Peer } = await import('peerjs');
  const peer: Peer = new Peer(options());
  const joined = new Promise<PlayerLink>((resolve, reject) => {
    const fail = (message: string) => {
      peer.destroy();
      reject(new Error(message));
    };
    peer.on('open', () => {
      const line = peer.connect(PREFIX + code, { reliable: true });
      line.on('open', () => {
        const link = linkOver<Parameters<PlayerLink['send']>[0], { type: string }>(line);
        const { close } = link;
        resolve({
          ...link,
          close: () => {
            close();
            peer.destroy();
          },
        } as PlayerLink);
      });
      line.on('error', () => fail('The host could not be reached.'));
    });
    peer.on('error', (error) =>
      fail(
        error.type === 'peer-unavailable'
          ? `There is no open room with the code ${code}. Check it with your host.`
          : NO_SERVICE,
      ),
    );
  });
  return withTimeout(
    joined,
    'No connection to the host. One of the two networks may be blocking direct connections.',
    () => peer.destroy(),
  );
};
