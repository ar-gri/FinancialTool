/**
 * Keeps the app running in the system tray while a comdirect session is active, so the renderer's
 * periodic sync keeps the session alive after the window is closed. Without an active session the
 * window closes and quits the app as before. The session ends on its own 30 days after the TAN
 * (see `MAX_SESSION_MS`), after which the tray and the sync stop.
 *
 * `electron` is passed in so the logic can be tested without Electron. `follow(status)` and
 * `signInNeeded()` are the hooks for `registerComdirectIpc`.
 */
function createBackground({ app, Tray, Menu, Notification, icon, showWindow, isWindowVisible }) {
  let active = false;
  /** The user's choice; off until the renderer reports it, so a fresh start never hides the window. */
  let enabled = false;
  let quitting = false;
  let tray = null;

  app.on('before-quit', () => {
    quitting = true;
  });

  function ensureTray() {
    if (tray) return;
    tray = new Tray(icon);
    tray.setToolTip('Kakeibo');
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Open', click: open },
        { label: 'Quit', click: () => app.quit() },
      ]),
    );
    tray.on('click', open);
  }

  /** Opens the window; once the session is over the tray has nothing left to keep alive. */
  function open() {
    showWindow();
    if (!active) removeTray();
  }

  function removeTray() {
    tray?.destroy();
    tray = null;
  }

  return {
    /** Windows does not emit `before-quit` on logout or shutdown; a hidden window must not block it. */
    markQuitting() {
      quitting = true;
    },
    /** For the window's `close` event: true when the window should hide instead of close. */
    shouldHide() {
      if (quitting || !active || !enabled) return false;
      ensureTray();
      return true;
    },
    setEnabled(value) {
      enabled = value === true;
      if (!enabled) removeTray();
    },
    follow(status) {
      active = status?.state === 'active';
      if (!active) removeTray();
    },
    /** The sync cannot continue; tell the user when no window shows the banner. */
    signInNeeded() {
      active = false;
      // A hidden window keeps its tray entry, the only way to reach or quit the app.
      if (isWindowVisible()) return removeTray();
      const notice = new Notification({
        title: 'Kakeibo',
        body: 'The comdirect update is paused. Open the app and sign in again with a TAN.',
      });
      notice.on('click', open);
      notice.show();
    },
  };
}

module.exports = { createBackground };
