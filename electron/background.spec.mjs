import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const { createBackground } = require('./background.js');

function setup({ visible = false } = {}) {
  const listeners = {};
  const trays = [];
  const notices = [];
  class Tray {
    constructor() {
      this.destroyed = false;
      this.handlers = {};
      trays.push(this);
    }
    setToolTip() {}
    setContextMenu() {}
    on(event, fn) {
      this.handlers[event] = fn;
    }
    destroy() {
      this.destroyed = true;
    }
  }
  class Notification {
    constructor(options) {
      this.options = options;
      this.handlers = {};
      notices.push(this);
    }
    on(event, fn) {
      this.handlers[event] = fn;
    }
    show() {
      this.shown = true;
    }
  }
  const showWindow = vi.fn();
  const state = { visible };
  const background = createBackground({
    app: { on: (event, fn) => (listeners[event] = fn), quit: vi.fn() },
    Tray,
    Menu: { buildFromTemplate: (template) => template },
    Notification,
    icon: {},
    showWindow,
    isWindowVisible: () => state.visible,
  });
  return { background, listeners, trays, notices, showWindow, state };
}

describe('background mode', () => {
  it('closes the window normally without an active session', () => {
    const { background, trays } = setup();
    expect(background.shouldHide()).toBe(false);
    expect(trays).toHaveLength(0);
  });

  it('does not hide before the user allowed it, or after they switched it off', () => {
    const { background, trays } = setup();
    background.follow({ state: 'active' });
    expect(background.shouldHide()).toBe(false);
    background.setEnabled(true);
    expect(background.shouldHide()).toBe(true);
    background.setEnabled(false);
    expect(trays[0].destroyed).toBe(true);
    expect(background.shouldHide()).toBe(false);
  });

  it('hides to the tray while a session is active, with one tray entry', () => {
    const { background, trays } = setup();
    background.setEnabled(true);
    background.follow({ state: 'active' });
    expect(background.shouldHide()).toBe(true);
    expect(background.shouldHide()).toBe(true);
    expect(trays).toHaveLength(1);
  });

  it('lets the window close while quitting', () => {
    const { background, listeners } = setup();
    background.setEnabled(true);
    background.follow({ state: 'active' });
    listeners['before-quit']();
    expect(background.shouldHide()).toBe(false);
  });

  it('lets the window close once the system is shutting down', () => {
    const { background } = setup();
    background.setEnabled(true);
    background.follow({ state: 'active' });
    background.markQuitting();
    expect(background.shouldHide()).toBe(false);
  });

  it('removes the tray when the session ends', () => {
    const { background, trays } = setup();
    background.setEnabled(true);
    background.follow({ state: 'active' });
    background.shouldHide();
    background.follow({ state: 'expired' });
    expect(trays[0].destroyed).toBe(true);
    expect(background.shouldHide()).toBe(false);
  });

  it('notifies when the session ends behind a hidden window and keeps the tray', () => {
    const { background, trays, notices, showWindow } = setup({ visible: false });
    background.setEnabled(true);
    background.follow({ state: 'active' });
    background.shouldHide();
    background.signInNeeded();
    expect(notices).toHaveLength(1);
    expect(notices[0].shown).toBe(true);
    expect(trays[0].destroyed).toBe(false);
    notices[0].handlers.click();
    expect(showWindow).toHaveBeenCalled();
    expect(trays[0].destroyed).toBe(true);
  });

  it('shows no notification when the window is visible', () => {
    const { background, notices } = setup({ visible: true });
    background.setEnabled(true);
    background.follow({ state: 'active' });
    background.signInNeeded();
    expect(notices).toHaveLength(0);
  });
});
