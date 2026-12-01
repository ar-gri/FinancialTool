import { Component, computed, inject } from '@angular/core';
import { Store } from '../data/store';
import { WARDROBE_ITEMS, wearingSummary } from '../game/items';
import { Mochi } from '../mascot/mochi';
import { EmptyState } from '../ui/empty-state';

@Component({
  selector: 'app-wardrobe-view',
  imports: [EmptyState, Mochi],
  styleUrl: './wardrobe-view.css',
  templateUrl: './wardrobe-view.html',
})
export class WardrobeView {
  protected readonly store = inject(Store);
  protected readonly hasItems = computed(() => this.store.game().ownedItems.length > 0);

  protected readonly equipped = computed(() => this.store.game().equipped);
  protected readonly summary = computed(() => wearingSummary(this.equipped()));
  protected readonly items = computed(() => {
    const { ownedItems } = this.store.game();
    const equipped = this.equipped();
    return WARDROBE_ITEMS.map((item) => {
      const owned = ownedItems.includes(item.id);
      const worn = owned && equipped[item.slot] === item.id;
      return { ...item, owned, worn, tag: worn ? 'Wearing' : owned ? 'Wear' : 'Locked' };
    });
  });
}
