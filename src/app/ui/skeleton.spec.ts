import { TestBed } from '@angular/core/testing';
import { Skeleton, SkeletonKind } from './skeleton';

function render(kind: SkeletonKind) {
  const fixture = TestBed.createComponent(Skeleton);
  fixture.componentRef.setInput('kind', kind);
  fixture.componentRef.setInput('label', 'Loading');
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('Skeleton', () => {
  it.each(['overview', 'list', 'budgets', 'annual'] as const)('renders blocks for %s', (kind) => {
    const el = render(kind);
    expect(el.querySelectorAll('.block').length).toBeGreaterThan(1);
    expect(el.textContent).toContain('Loading');
  });
});
