import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { TextKey } from '../i18n/en';
import { TPipe } from '../i18n/t.pipe';
import { Card } from '../ui/card';
import { Field } from '../ui/field';
import { SyncProblem, SyncService } from './sync-service';
import { Button } from '../ui/button';
import { Toggle } from '../ui/toggle';
import { List } from '../ui/list';
import { ListRow } from '../ui/list-row';

const PROBLEM_KEYS: Record<SyncProblem, TextKey> = {
  'wrong-passphrase': 'sync.problemPassphrase',
  reconnect: 'sync.problemReconnect',
  conflict: 'sync.problemConflict',
  'login-denied': 'sync.problemDenied',
  'login-expired': 'sync.problemExpired',
  incomplete: 'sync.problemIncomplete',
  'passphrase-short': 'sync.problemPassphraseShort',
  failed: 'sync.problemFailed',
};

const KIND_KEYS: Record<string, TextKey> = {
  categories: 'sync.kind.categories',
  transactions: 'sync.kind.transactions',
  recurring: 'sync.kind.recurring',
  categoryRules: 'sync.kind.categoryRules',
  savingsTransfers: 'sync.kind.savingsTransfers',
  goals: 'sync.kind.goals',
  deposits: 'sync.kind.deposits',
  pocketMoney: 'sync.kind.pocketMoney',
  pocketSpends: 'sync.kind.pocketSpends',
  reflections: 'sync.kind.reflections',
  settings: 'sync.kind.settings',
  game: 'sync.kind.game',
  categoryKeywords: 'sync.kind.categoryKeywords',
};

/** Switches the device sync on and holds the data it needs: Google client, passphrase, login. */
@Component({
  selector: 'app-sync-view',
  imports: [Toggle, Card, Field, Button, TPipe, DatePipe, List, ListRow],
  styleUrl: './sync-view.css',
  templateUrl: './sync-view.html',
})
export class SyncView {
  protected readonly sync = inject(SyncService);

  protected readonly connected = computed(() => this.sync.settings().refreshToken !== null);
  protected readonly problemKey = computed(() => {
    const problem = this.sync.problem();
    return problem ? PROBLEM_KEYS[problem] : null;
  });

  protected readonly overwrittenRows = computed(() =>
    this.sync
      .report()
      .overwritten.map((r) => ({
        ...r,
        kindKey: KIND_KEYS[r.kind] ?? 'sync.kind.settings',
        changeKey: (r.change === 'removed'
          ? 'sync.overwrittenRemoved'
          : 'sync.overwrittenReplaced') satisfies TextKey,
      }))
      .reverse(),
  );
  protected readonly listOpen = signal(false);

  protected readonly copied = signal<boolean | null>(null);

  protected readonly openFailed = signal(false);

  protected async onOpenLogin(event: Event, url: string): Promise<void> {
    if (!this.sync.opensLoginPage) return;
    event.preventDefault();
    this.openFailed.set(!(await this.sync.openLoginPage(url)));
  }

  protected async onCopyCode(code: string): Promise<void> {
    this.copied.set(await this.sync.copyText(code));
  }

  protected onToggle(enabled: boolean): void {
    void this.sync.setEnabled(enabled);
  }

  protected onField(name: 'clientId' | 'clientSecret' | 'passphrase', event: Event): void {
    void this.sync.save({ [name]: (event.target as HTMLInputElement).value });
  }
}
