import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { EquipSlot } from '../data/model';
import { I18n } from '../i18n/i18n';
import { TPipe } from '../i18n/t.pipe';
import { Store } from '../data/store';
import { isoDay } from '../game/days';
import { NOW } from '../game/game';
import { WARDROBE_ITEMS, wearingSummary } from '../game/items';
import { Mochi } from '../mascot/mochi';
import { EmptyState } from '../ui/empty-state';
import { ProgressBar } from '../ui/progress-bar';
import { Tag } from '../ui/tag';
import { Card } from '../ui/card';
import { Button } from '../ui/button';

@Component({
  selector: 'app-wardrobe-view',
  imports: [Card, Button, EmptyState, Mochi, ProgressBar, Tag, TPipe],
  styleUrl: './wardrobe-view.css',
  templateUrl: './wardrobe-view.html',
})
export class WardrobeView {
  protected readonly store = inject(Store);
  private readonly now = inject(NOW);
  private readonly i18n = inject(I18n);
  protected readonly hasItems = computed(() => this.store.game().ownedItems.length > 0);

  /** The locked item shown on Mochi as a goal, or null. */
  protected readonly previewId = signal<string | null>(null);
  /** Items that were new when the view opened; they keep their dot until the user leaves. */
  private readonly fresh = new Set(this.store.game().newItems ?? []);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.store.markItemsSeen());
  }

  protected readonly equipped = computed(() => this.store.game().equipped);
  protected readonly summary = computed(() =>
    wearingSummary(this.equipped(), (key, params) => this.i18n.t(key, params)),
  );
  protected readonly items = computed(() => {
    const { ownedItems, newItems } = this.store.game();
    const equipped = this.equipped();
    const data = this.store.data();
    const today = isoDay(this.now());
    return WARDROBE_ITEMS.map((item) => {
      const owned = ownedItems.includes(item.id);
      const worn = owned && equipped[item.slot] === item.id;
      return {
        ...item,
        owned,
        worn,
        isNew: owned && (this.fresh.has(item.id) || !!newItems?.includes(item.id)),
        previewing: this.previewId() === item.id,
        progress: owned ? null : (item.progress?.(data, today) ?? null),
        tag: worn ? 'wardrobe.tagWearing' : owned ? 'wardrobe.tagWear' : 'wardrobe.tagLocked',
      };
    });
  });

  /** The locked item being previewed with its progress, or null. */
  protected readonly preview = computed(
    () => this.items().find((i) => i.previewing && !i.owned) ?? null,
  );

  /** What Mochi wears in the preview card: the previewed item replaces its slot. */
  protected worn(slot: EquipSlot): string | null {
    const equipped = this.equipped();
    const p = this.preview();
    if (p && p.slot === slot) return p.id;
    return (equipped[slot] as string | null | undefined) ?? null;
  }

  protected progressPercent(p: { current: number; target: number }): number {
    return Math.round((p.current / p.target) * 100);
  }

  protected onItem(item: { id: string; owned: boolean }): void {
    if (item.owned) {
      this.previewId.set(null);
      this.store.toggleItem(item.id);
      this.store.markItemsSeen([item.id]);
      this.fresh.delete(item.id);
    } else {
      this.previewId.update((id) => (id === item.id ? null : item.id));
    }
  }
}
