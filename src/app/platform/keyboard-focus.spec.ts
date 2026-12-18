import { keepFocusedFieldVisible } from './keyboard-focus';

describe('keepFocusedFieldVisible', () => {
  let stop: () => void;
  let input: HTMLInputElement;
  let scroll: ReturnType<typeof vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>>;

  beforeEach(() => {
    vi.useFakeTimers();
    input = document.createElement('input');
    document.body.append(input);
    scroll = vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>();
    input.scrollIntoView = scroll;
    stop = keepFocusedFieldVisible();
  });

  afterEach(() => {
    stop();
    input.remove();
    vi.useRealTimers();
  });

  it('scrolls a focused field into view once the keyboard is up', () => {
    input.focus();
    expect(scroll).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300);
    expect(scroll).toHaveBeenCalledWith({ block: 'center', inline: 'nearest' });
  });

  it('scrolls again when the window resizes under the focused field', () => {
    input.focus();
    window.dispatchEvent(new Event('resize'));
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it('ignores a resize when no field is focused', () => {
    window.dispatchEvent(new Event('resize'));
    expect(scroll).not.toHaveBeenCalled();
  });

  it('stops listening once removed', () => {
    stop();
    input.focus();
    vi.advanceTimersByTime(300);
    expect(scroll).not.toHaveBeenCalled();
  });
});
