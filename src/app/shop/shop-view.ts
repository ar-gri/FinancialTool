import { Component, computed, inject, signal } from '@angular/core';
import { Store } from '../data/store';
import { goldBalance } from '../game/gold';
import { WARDROBE_ITEMS, WardrobeItem } from '../game/items';
import { TPipe } from '../i18n/t.pipe';
import { Mochi } from '../mascot/mochi';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { Tag } from '../ui/tag';

interface ShopItem extends Omit<WardrobeItem, 'price'> {
  price: number;
}

/** The skins that have a gold price; boss-only items are not sold here. */
const SHOP_ITEMS = WARDROBE_ITEMS.filter(
  (item): item is WardrobeItem & ShopItem => item.price !== undefined,
);

@Component({
  selector: 'app-shop-view',
  imports: [Button, Card, ConfirmDialog, Mochi, Tag, TPipe],
  styleUrl: './shop-view.css',
  templateUrl: './shop-view.html',
})
export class ShopView {
  protected readonly store = inject(Store);
  protected readonly gold = computed(() => goldBalance(this.store.game()));

  /** The item the user is about to buy; null while no confirmation is open. */
  protected readonly pending = signal<ShopItem | null>(null);

  protected readonly items = computed(() => {
    const { ownedItems } = this.store.game();
    return SHOP_ITEMS.map((item) => {
      const owned = ownedItems.includes(item.id);
      return { ...item, owned, affordable: item.price <= this.gold() };
    });
  });

  protected confirm(): void {
    const item = this.pending();
    if (item) this.store.buyItem(item.id);
    this.pending.set(null);
  }
}
