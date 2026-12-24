/**
 * The desktop app: one window that shows the built game. The page gets no access to the computer
 * beyond what a web page has.
 */
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BrowserWindow, Menu, app, dialog, protocol, session } from 'electron';

const GAME = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const HOME = 'tidehold://game/index.html';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};
/** Only the game's own files run. Connections go out for online rooms alone. */
const POLICY = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "connect-src 'self' https: wss: http://localhost:* ws://localhost:*",
  "object-src 'none'",
  "base-uri 'none'",
].join('; ');

// A real address instead of a file path, so that saved games and workers behave as on a website.
protocol.registerSchemesAsPrivileged([
  { scheme: 'tidehold', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const serve = async (request) => {
  const path = normalize(join(GAME, decodeURIComponent(new URL(request.url).pathname)));
  if (!path.startsWith(GAME + sep)) return new Response('Not found', { status: 404 });
  try {
    return new Response(await readFile(path), {
      headers: {
        'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream',
        'Content-Security-Policy': POLICY,
      },
    });
  } catch {
    return new Response('Not found', { status: 404 });
  }
};

const openWindow = () => {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    show: false,
    backgroundColor: '#1b110b',
    title: 'Tidehold',
    webPreferences: {
      // The host's computer runs the game for everyone, also while the window is minimized.
      backgroundThrottling: false,
    },
  });
  window.once('ready-to-show', () => {
    window.maximize();
    window.show();
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => {
    if (!event.url.startsWith('tidehold://game/')) event.preventDefault();
  });
  window.webContents.on('before-input-event', (event, { type, key }) => {
    if (type !== 'keyDown' || key !== 'F11') return;
    window.setFullScreen(!window.isFullScreen());
    event.preventDefault();
  });
  // The page names its window "Your turn" when it is.
  window.on('page-title-updated', (_event, title) => {
    window.flashFrame(title.startsWith('Your turn') && !window.isFocused());
  });
  window.on('focus', () => window.flashFrame(false));
  // The page objects to closing while others play in its room.
  window.webContents.on('will-prevent-unload', (event) => {
    const answer = dialog.showMessageBoxSync(window, {
      type: 'question',
      title: 'Tidehold',
      message: 'Close Tidehold?',
      detail: 'You are the host, so this stops the game for everyone in your room.',
      buttons: ['Stay', 'Close'],
      defaultId: 0,
      cancelId: 0,
    });
    if (answer === 1) event.preventDefault();
  });
  void window.loadURL(HOME);
  return window;
};

// Two copies side by side would overwrite each other's saved games.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  let window = null;
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(() => {
    // Without a menu, but with the usual keys for copying a room code on a Mac.
    Menu.setApplicationMenu(
      process.platform === 'darwin'
        ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }])
        : null,
    );
    protocol.handle('tidehold', serve);
    session.defaultSession.setPermissionRequestHandler((_page, permission, answer) =>
      answer(permission === 'clipboard-sanitized-write'),
    );
    window = openWindow();
  });
}
