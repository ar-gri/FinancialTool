import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { GameState, StoreData } from './model';
import { STORAGE } from './storage';

export function emptyGameState(): GameState {
  return {
    xp: 0,
    level: 1,
    streakDays: 0,
    ownedItems: [],
    equipped: { head: null, face: null, neck: null },
    boss: null,
  };
}

export function emptyData(): StoreData {
  return {
    version: 1,
    categories: [],
    transactions: [],
    recurring: [],
    game: emptyGameState(),
    settings: { monthlyBudgetCents: 0 },
  };
}

@Injectable({ providedIn: 'root' })
export class Store {
  private readonly storage = inject(STORAGE);
  private readonly state = signal<StoreData>(emptyData());
  /** The data object last loaded from or written to storage; used to skip redundant saves. */
  private persisted: StoreData | null = null;
  private loaded = false;

  readonly data = this.state.asReadonly();
  readonly categories = computed(() => this.state().categories);
  readonly transactions = computed(() => this.state().transactions);
  readonly recurring = computed(() => this.state().recurring);
  readonly game = computed(() => this.state().game);
  readonly settings = computed(() => this.state().settings);

  constructor() {
    // Effects run once per change-detection flush, so several updates in a row cause one save.
    effect(() => {
      const data = this.state();
      if (!this.loaded || data === this.persisted) return;
      this.persisted = data;
      this.storage.save(data).catch((err) => console.error('Saving failed', err));
    });
  }

  /** Loads the stored data. Call once at startup, before the first view renders. */
  async init(): Promise<void> {
    const stored = await this.storage.load();
    this.persisted = stored ?? emptyData();
    this.state.set(this.persisted);
    this.loaded = true;
  }

  update(recipe: (data: StoreData) => StoreData): void {
    this.state.update(recipe);
  }
}
