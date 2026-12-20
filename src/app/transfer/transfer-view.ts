import { Component, computed, inject, signal } from '@angular/core';
import { DataTransfer } from '../data/data-transfer';
import { ExportFile, ParseFailure } from '../data/transfer-file';
import { ImportMode } from '../data/transfer-plan';
import { TextKey } from '../i18n/en';
import { TPipe } from '../i18n/t.pipe';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Radio } from '../ui/radio';
import { List } from '../ui/list';
import { ListRow } from '../ui/list-row';

const ERROR_KEYS: Record<ParseFailure, TextKey> = {
  'not-json': 'transfer.errorNotJson',
  'not-export': 'transfer.errorNotExport',
  'unknown-version': 'transfer.errorVersion',
  invalid: 'transfer.errorInvalid',
  'invalid-receipt': 'transfer.errorReceipt',
};

interface Message {
  key: TextKey;
  params?: Record<string, number>;
}

/** Export everything to one file, and import such a file after a preview. */
@Component({
  selector: 'app-transfer-view',
  imports: [Radio, Card, Button, TPipe, List, ListRow],
  styleUrl: './transfer-view.css',
  templateUrl: './transfer-view.html',
})
export class TransferView {
  private readonly transfer = inject(DataTransfer);

  protected readonly busy = signal(false);
  protected readonly exportMessages = signal<Message[]>([]);
  protected readonly exportFailed = signal(false);

  protected readonly fileName = signal<string | null>(null);
  protected readonly file = signal<ExportFile | null>(null);
  protected readonly error = signal<TextKey | null>(null);
  protected readonly mode = signal<ImportMode>('merge');
  protected readonly resultMessages = signal<Message[]>([]);
  protected readonly applyFailed = signal(false);

  /** Recomputed from the current data, so the preview follows changes made after choosing the file. */
  protected readonly plan = computed(() => {
    const file = this.file();
    return file ? this.transfer.preview(file, this.mode()) : null;
  });
  protected readonly nothingNew = computed(() => {
    const plan = this.plan();
    return !!plan && plan.mode === 'merge' && plan.rows.every((r) => r.added === 0);
  });

  protected async export(): Promise<void> {
    this.busy.set(true);
    this.exportFailed.set(false);
    this.exportMessages.set([]);
    try {
      const { done, missingReceipts } = await this.transfer.export();
      const messages: Message[] = [
        { key: done ? 'transfer.exportDone' : 'transfer.exportCancelled' },
      ];
      if (done && missingReceipts > 0) {
        messages.push({ key: 'transfer.exportMissing', params: { count: missingReceipts } });
      }
      this.exportMessages.set(messages);
    } catch {
      this.exportFailed.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  protected onPick(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) void this.load(file);
    // Allows picking the same file again.
    input.value = '';
  }

  private async load(file: File): Promise<void> {
    this.file.set(null);
    this.error.set(null);
    this.resultMessages.set([]);
    this.applyFailed.set(false);
    this.fileName.set(file.name);
    let text: string;
    try {
      text = await file.text();
    } catch {
      this.error.set('transfer.errorRead');
      return;
    }
    const result = this.transfer.parse(text);
    if (result.ok) this.file.set(result.file);
    else this.error.set(ERROR_KEYS[result.reason]);
  }

  protected setMode(mode: ImportMode): void {
    this.mode.set(mode);
  }

  protected async apply(): Promise<void> {
    const file = this.file();
    if (!file || this.busy()) return;
    this.busy.set(true);
    this.applyFailed.set(false);
    try {
      const { lostReceipts } = await this.transfer.apply(file, this.mode());
      const messages: Message[] = [{ key: 'transfer.done' }];
      if (lostReceipts > 0) {
        messages.push({ key: 'transfer.lostReceipts', params: { count: lostReceipts } });
      }
      this.resultMessages.set(messages);
      this.file.set(null);
      this.fileName.set(null);
    } catch {
      this.applyFailed.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  protected kindKey(kind: string): TextKey {
    return `transfer.kind.${kind}` as TextKey;
  }
}
