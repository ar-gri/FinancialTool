import { installEnterKeyHints } from './enter-key-hints';

describe('installEnterKeyHints', () => {
  let stop: () => void;
  let host: HTMLElement;

  const mount = (html: string): void => {
    host = document.createElement('div');
    host.innerHTML = html;
    document.body.append(host);
  };
  const field = (id: string) => host.querySelector<HTMLInputElement>(`#${id}`)!;
  const enter = (el: HTMLElement): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    return event;
  };

  beforeEach(() => {
    stop = installEnterKeyHints();
  });
  afterEach(() => {
    stop();
    host.remove();
  });

  it('shows Next on a field with another after it and Done on the last one', () => {
    mount('<form><input id="a" type="text"><input id="b" inputmode="decimal"></form>');
    field('a').focus();
    field('b').focus();
    expect(field('a').getAttribute('enterkeyhint')).toBe('next');
    expect(field('b').getAttribute('enterkeyhint')).toBe('done');
  });

  it('shows Search on a search box and keeps a hint written in the template', () => {
    mount(
      '<form><input id="s" type="search"><input id="k" enterkeyhint="go"><input id="z"></form>',
    );
    field('s').focus();
    field('k').focus();
    expect(field('s').getAttribute('enterkeyhint')).toBe('search');
    expect(field('k').getAttribute('enterkeyhint')).toBe('go');
  });

  it('skips checkboxes and selects the next real field', () => {
    mount(
      '<form><input id="a"><input type="checkbox"><select id="s"><option>x</option></select></form>',
    );
    field('a').focus();
    expect(field('a').getAttribute('enterkeyhint')).toBe('next');
  });

  it('moves focus on Enter from a Next field instead of submitting', () => {
    mount('<form><input id="a"><input id="b"></form>');
    field('a').focus();
    expect(enter(field('a')).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(field('b'));
  });

  it('lets Enter submit from the last field', () => {
    mount('<form><input id="a"><input id="b"></form>');
    field('b').focus();
    expect(enter(field('b')).defaultPrevented).toBe(false);
  });

  it('leaves fields outside a form to their own Enter handler', () => {
    mount('<input id="a"><input id="b">');
    field('a').focus();
    expect(field('a').getAttribute('enterkeyhint')).toBe('done');
    expect(enter(field('a')).defaultPrevented).toBe(false);
  });
});
