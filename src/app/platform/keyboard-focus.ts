const TEXT_FIELDS = 'input, textarea, select, [contenteditable="true"]';

/**
 * Keeps the focused field in view while the on-screen keyboard is open. Android shrinks the
 * WebView for the keyboard (`adjustResize`), but does not scroll the field into the smaller
 * area, so a field low in a dialog can stay hidden. Scrolls once on focus and again when the
 * window resizes under a focused field (the keyboard opening or the device rotating).
 */
export function keepFocusedFieldVisible(win: Window = window): () => void {
  const doc = win.document;
  const reveal = (): void => {
    const el = doc.activeElement;
    if (el instanceof HTMLElement && el.matches(TEXT_FIELDS)) {
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
  };
  // The keyboard animates in after focus, so wait for the resize before scrolling.
  const onFocusIn = (): void => void win.setTimeout(reveal, 300);
  doc.addEventListener('focusin', onFocusIn);
  win.addEventListener('resize', reveal);
  return () => {
    doc.removeEventListener('focusin', onFocusIn);
    win.removeEventListener('resize', reveal);
  };
}
