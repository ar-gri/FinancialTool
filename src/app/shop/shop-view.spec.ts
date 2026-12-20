import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { StoreData } from '../data/model';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { ShopView } from './shop-view';

async function render(goldEarned: number, owned: string[] = []) {
  const base = emptyData();
  const stored: StoreData = { ...base, game: { ...base.game, goldEarned, ownedItems: owned } };
  const bridge: StorageBridge = {
    load: () => Promise.resolve(stored),
    save: () => Promise.resolve(),
  };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: STORAGE, useValue: bridge }],
  });
  const store = TestBed.inject(Store);
  await store.init();
  const fixture = TestBed.createComponent(ShopView);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const q = (id: string) => root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const click = async (id: string) => {
    q(id)!.click();
    await fixture.whenStable();
  };
  return { root, store, q, click };
}

describe('ShopView', () => {
  it('lists only items with a price and leaves boss items out', async () => {
    const { root, q } = await render(0);
    expect(root.querySelectorAll('[data-testid^="shop-item-"]').length).toBe(9);
    expect(q('shop-item-crown')).toBeNull();
    expect(q('shop-buy-hachimaki')!.textContent).toContain('150');
  });

  it('disables buy when the gold is too low and says how much is missing', async () => {
    const { q } = await render(100);
    expect((q('shop-buy-hachimaki') as HTMLButtonElement).disabled).toBe(true);
    expect(q('shop-missing')!.textContent).toContain('50');
  });

  it('asks first, then buys, updates the gold and marks the item owned', async () => {
    const { q, click, store } = await render(200);
    await click('shop-buy-hachimaki');
    expect(q('shop-confirm')).not.toBeNull();
    expect(store.game().ownedItems).not.toContain('hachimaki');
    await click('shop-confirm-yes');
    expect(store.game().ownedItems).toContain('hachimaki');
    expect(q('shop-gold')!.textContent).toContain('50');
    expect(q('shop-buy-hachimaki')).toBeNull();
    expect(q('shop-item-hachimaki')!.textContent).toContain('Owned');
    expect(q('shop-confirm')).toBeNull();
  });

  it('buys nothing when the question is cancelled', async () => {
    const { q, click, store } = await render(200);
    await click('shop-buy-hachimaki');
    await click('shop-confirm-no');
    expect(store.game().ownedItems).not.toContain('hachimaki');
    expect(q('shop-confirm')).toBeNull();
  });
});
