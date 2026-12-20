import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from '../app';
import { appConfig } from '../app.config';
import { StoreData } from '../data/model';
import { STORAGE, StorageBridge } from '../data/storage';
import { emptyData, Store } from '../data/store';
import { I18n } from '../i18n/i18n';
import { WardrobeView } from './wardrobe-view';

async function render(
  owned: string[],
  equipped = { head: null, face: null, neck: null } as {
    head: string | null;
    face: string | null;
    neck: string | null;
  },
) {
  const base = emptyData();
  const stored: StoreData = { ...base, game: { ...base.game, ownedItems: owned, equipped } };
  const saved: StoreData[] = [];
  const bridge: StorageBridge = {
    load: () => Promise.resolve(stored),
    save: (data) => {
      saved.push(data);
      return Promise.resolve();
    },
  };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: STORAGE, useValue: bridge }],
  });
  const store = TestBed.inject(Store);
  await store.init();
  const fixture = TestBed.createComponent(WardrobeView);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const item = (id: string) => root.querySelector<HTMLButtonElement>(`[data-testid="item-${id}"]`)!;
  const tag = (id: string) => item(id).querySelector('[data-testid="item-tag"]')!.textContent;
  const summary = () => root.querySelector('[data-testid="wearing-summary"]')!.textContent;
  return { fixture, root, store, saved, item, tag, summary };
}

describe('WardrobeView', () => {
  it('shows all thirteen items with name and Boss only tag for boss items when nothing is owned', async () => {
    const { root, item, tag, summary } = await render([]);
    expect(root.querySelectorAll('.item').length).toBe(13);
    expect(item('crown').textContent).toContain('Gold crown');
    expect(item('crown').textContent).toContain('Defeat the boss of January, May or September');
    expect(tag('crown')).toBe('Boss only');
    expect(tag('hachimaki')).toBe('150 gold');
    expect(summary()).toBe('Wearing nothing');
    expect(root.querySelector('[data-testid=wardrobe-empty]')).not.toBeNull();
  });

  it('shows no empty state once an item is owned', async () => {
    const { root } = await render(['crown']);
    expect(root.querySelector('[data-testid=wardrobe-empty]')).toBeNull();
  });

  it('tags owned items Wear and worn items Wearing', async () => {
    const { tag } = await render(['hachimaki', 'glasses'], {
      head: 'hachimaki',
      face: null,
      neck: null,
    });
    expect(tag('hachimaki')).toBe('Wearing');
    expect(tag('glasses')).toBe('Wear');
    expect(tag('scarf')).toBe('250 gold');
  });

  it('wears the Christmas hoodie in the body slot and draws the dachshund', async () => {
    const { fixture, root, item, tag, summary } = await render(['xmas-hoodie']);
    expect(root.querySelector('.dog-body')).toBeNull();
    item('xmas-hoodie').click();
    await fixture.whenStable();
    expect(tag('xmas-hoodie')).toBe('Wearing');
    expect(summary()).toBe('Wearing Christmas dachshund hoodie');
    expect(root.querySelector('.dog-body')).not.toBeNull();
  });

  it('equips on tap, swaps within a slot and unequips on a second tap', async () => {
    const { fixture, store, item, tag, summary } = await render(['hachimaki', 'kasa', 'glasses']);
    item('hachimaki').click();
    item('glasses').click();
    await fixture.whenStable();
    expect(summary()).toBe('Wearing Hachimaki, Round glasses');

    item('kasa').click();
    await fixture.whenStable();
    expect(store.game().equipped.head).toBe('kasa');
    expect(tag('hachimaki')).toBe('Wear');
    expect(summary()).toBe('Wearing Straw kasa, Round glasses');

    item('kasa').click();
    await fixture.whenStable();
    expect(store.game().equipped.head).toBeNull();
    expect(summary()).toBe('Wearing Round glasses');
  });

  it('dims locked items and previews them on Mochi instead of wearing them', async () => {
    const { fixture, root, store, item } = await render(['hachimaki']);
    expect(item('crown').classList).toContain('locked');
    item('crown').click();
    await fixture.whenStable();
    expect(store.game().equipped.head).toBeNull();
    expect(root.querySelector('app-mochi .crown-edge')).toBeTruthy();
    expect(root.querySelector('[data-testid="item-preview"]')?.textContent).toContain(
      'Defeat the boss of January, May or September',
    );
    item('crown').click();
    await fixture.whenStable();
    expect(root.querySelector('[data-testid="item-preview"]')).toBeNull();
    expect(root.querySelector('app-mochi .crown-edge')).toBeNull();
  });

  it('shows the gold balance and a disabled buy button while gold is missing', async () => {
    const { fixture, root, store, item } = await render([]);
    store.update((d) => ({ ...d, game: { ...d.game, goldEarned: 100 } }));
    await fixture.whenStable();
    expect(root.querySelector('[data-testid="wardrobe-gold"]')?.textContent).toContain('100');
    item('hachimaki').click();
    await fixture.whenStable();
    const buy = root.querySelector<HTMLButtonElement>('[data-testid="item-buy"]')!;
    expect(buy.textContent).toContain('Buy for 150 gold');
    expect(buy.disabled).toBe(true);
    expect(root.querySelector('[data-testid="item-missing"]')?.textContent).toContain('50 more');
  });

  it('buys the previewed item with gold and then lets the user wear it', async () => {
    const { fixture, root, store, item, tag } = await render([]);
    store.update((d) => ({ ...d, game: { ...d.game, goldEarned: 200 } }));
    item('hachimaki').click();
    await fixture.whenStable();
    root.querySelector<HTMLButtonElement>('[data-testid="item-buy"]')!.click();
    await fixture.whenStable();
    expect(store.game().ownedItems).toEqual(['hachimaki']);
    expect(root.querySelector('[data-testid="wardrobe-gold"]')?.textContent).toContain('50');
    expect(tag('hachimaki')).toBe('Wear');
    expect(root.querySelector('[data-testid="item-preview"]')).toBeNull();
  });

  it('offers no buy button for a boss item', async () => {
    const { fixture, root, item } = await render([]);
    item('crown').click();
    await fixture.whenStable();
    expect(root.querySelector('[data-testid="item-buy"]')).toBeNull();
    expect(root.querySelector('[data-testid="item-preview"]')?.textContent).toContain(
      'cannot be bought',
    );
  });

  it('marks new items with a dot and clears it once they are worn', async () => {
    const { fixture, root, store, item } = await render(['scarf']);
    store.update((d) => ({ ...d, game: { ...d.game, newItems: ['scarf'] } }));
    await fixture.whenStable();
    expect(item('scarf').querySelector('[data-testid="item-new"]')).toBeTruthy();
    item('scarf').click();
    await fixture.whenStable();
    expect(store.game().newItems).toEqual([]);
    expect(root.querySelector('[data-testid="item-new"]')).toBeNull();
  });

  it('clears every new dot when the view is left', async () => {
    const { fixture, store } = await render(['scarf']);
    store.update((d) => ({ ...d, game: { ...d.game, newItems: ['scarf'] } }));
    fixture.destroy();
    expect(store.game().newItems).toEqual([]);
  });

  it('draws the worn items on the large preview', async () => {
    const { root } = await render(['kasa'], { head: 'kasa', face: null, neck: null });
    expect(root.querySelector('app-mochi .kasa-edge')).toBeTruthy();
  });

  it('saves the outfit', async () => {
    const { fixture, saved, item } = await render(['scarf']);
    item('scarf').click();
    await fixture.whenStable();
    expect(saved.at(-1)?.game.equipped.neck).toBe('scarf');
  });
});

describe('wardrobe in the sidebar', () => {
  it('shows the outfit chosen in the wardrobe on the sidebar Mochi', async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: appConfig.providers,
    }).compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    // The app initializer loads stored data, so set the owned item only after it finished.
    TestBed.inject(Store).update((d) => ({ ...d, game: { ...d.game, ownedItems: ['crown'] } }));
    await TestBed.inject(Router).navigateByUrl('/wardrobe');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const sidebar = () => el.querySelector('[data-testid="mascot-slot"] app-mochi')!;
    expect(sidebar().querySelector('.crown-edge')).toBeNull();

    el.querySelector<HTMLButtonElement>('[data-testid="item-crown"]')!.click();
    await fixture.whenStable();
    expect(sidebar().querySelector('.crown-edge')).toBeTruthy();
  });
});

describe('new dot in the shell', () => {
  it('shows on the More tab and the wardrobe entry until the items are seen', async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: appConfig.providers,
    }).compileComponents();
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="more-new"]')).toBeNull();
    TestBed.inject(Store).update((d) => ({
      ...d,
      game: { ...d.game, ownedItems: ['crown'], newItems: ['crown'] },
    }));
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="more-new"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="wardrobe-new"]')).toBeTruthy();
    TestBed.inject(Store).markItemsSeen();
    await fixture.whenStable();
    expect(el.querySelector('[data-testid="more-new"]')).toBeNull();
    expect(el.querySelector('[data-testid="wardrobe-new"]')).toBeNull();
  });
});

describe('WardrobeView in German', () => {
  afterEach(() => TestBed.inject(I18n).setLanguage('en'));

  it('shows German tags, item names, unlock hints and wearing summary', async () => {
    const { fixture, item, tag, summary } = await render(['hachimaki', 'glasses'], {
      head: 'hachimaki',
      face: 'glasses',
      neck: null,
    });
    TestBed.inject(I18n).setLanguage('de');
    fixture.detectChanges();
    expect(tag('hachimaki')).toBe('Getragen');
    expect(tag('crown')).toBe('Nur vom Boss');
    expect(item('crown').textContent).toContain('Goldkrone');
    expect(item('crown').textContent).toContain('Besiege den Boss im Januar, Mai oder September');
    expect(summary()).toBe('Trägt Hachimaki, Runde Brille');
  });

  it('shows the empty state in German', async () => {
    const { fixture, root } = await render([]);
    TestBed.inject(I18n).setLanguage('de');
    fixture.detectChanges();
    const empty = root.querySelector('[data-testid=wardrobe-empty]')!;
    expect(empty.textContent).toContain('Mein Schrank ist leer!');
    expect(empty.querySelector('a')!.textContent).toContain('Zu den Quests');
    expect(root.querySelector('h2.label')?.textContent).toBe('GEGENSTÄNDE');
  });
});
