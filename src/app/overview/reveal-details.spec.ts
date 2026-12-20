import { revealDetails } from './reveal-details';

/** Builds a scroll container (top 0, bottom 600) with a title and details at the given vertical positions. */
function setup(titleTop: number, detailsBottom: number) {
  const container = document.createElement('div');
  container.style.overflowY = 'auto';
  Object.defineProperty(container, 'scrollHeight', { value: 2000 });
  Object.defineProperty(container, 'clientHeight', { value: 600 });
  container.getBoundingClientRect = () => ({ top: 0, bottom: 600 }) as DOMRect;
  const scrollBy = vi.fn();
  container.scrollBy = scrollBy;
  const title = document.createElement('button');
  title.getBoundingClientRect = () => ({ top: titleTop }) as DOMRect;
  const details = document.createElement('div');
  details.getBoundingClientRect = () => ({ bottom: detailsBottom }) as DOMRect;
  container.append(title, details);
  document.body.append(container);
  return { container, title, details, scrollBy };
}

function reducedMotion(reduce: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: reduce && query.includes('reduce'),
  })) as typeof window.matchMedia;
}

describe('revealDetails', () => {
  afterEach(() => document.body.replaceChildren());

  it('scrolls just far enough to show the details completely', () => {
    reducedMotion(false);
    const { title, details, scrollBy } = setup(300, 700);
    revealDetails(title, details);
    expect(scrollBy).toHaveBeenCalledWith({ top: 100, behavior: 'smooth' });
  });

  it('stops with the name at the top when the details do not fit', () => {
    reducedMotion(false);
    const { title, details, scrollBy } = setup(300, 1500);
    revealDetails(title, details);
    expect(scrollBy).toHaveBeenCalledWith({ top: 300, behavior: 'smooth' });
  });

  it('does not scroll when the details already fit', () => {
    const { title, details, scrollBy } = setup(300, 500);
    revealDetails(title, details);
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('jumps instead of animating with reduced motion', () => {
    reducedMotion(true);
    const { title, details, scrollBy } = setup(300, 700);
    revealDetails(title, details);
    expect(scrollBy).toHaveBeenCalledWith({ top: 100, behavior: 'auto' });
  });
});
