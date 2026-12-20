/** Nearest ancestor that actually scrolls (the page container differs between desktop and mobile). */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const overflowY = getComputedStyle(p).overflowY;
    if ((overflowY === 'auto' || overflowY === 'scroll') && p.scrollHeight > p.clientHeight) {
      return p;
    }
  }
  return null;
}

/**
 * Scrolls down just enough to show `details` completely. When they are taller than the room,
 * it stops with `title` at the top so the person's name stays visible.
 * It never scrolls up, so details that already fit leave the page alone.
 */
export function revealDetails(title: HTMLElement, details: HTMLElement): void {
  const container = scrollParent(title);
  if (!container) return;
  const view = container.getBoundingClientRect();
  const missing = details.getBoundingClientRect().bottom - view.bottom;
  const roomAboveTitle = title.getBoundingClientRect().top - view.top;
  const distance = Math.min(missing, roomAboveTitle);
  if (distance <= 0) return;
  // Reduced motion is read at call time so a changed OS setting applies without a reload.
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
  container.scrollBy({ top: distance, behavior: reduce ? 'auto' : 'smooth' });
}
