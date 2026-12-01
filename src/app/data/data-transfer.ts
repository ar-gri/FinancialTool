import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { STORAGE } from './storage';
import { Store } from './store';
import { buildExport, ExportFile, fromBase64, parseExport, ParseResult } from './transfer-file';
import { ImportMode, ImportPlan, planImport } from './transfer-plan';

export interface ExportOutcome {
  /** False when the user closed the save or share dialog. */
  done: boolean;
  /** Transactions whose receipt file could not be read and so is not in the file. */
  missingReceipts: number;
}

export interface ImportOutcome {
  /** Receipts of imported transactions that were not stored; those transactions have none now. */
  lostReceipts: number;
}

/** Moves the whole data set, receipts included, between devices as one file. */
@Injectable({ providedIn: 'root' })
export class DataTransfer {
  private readonly storage = inject(STORAGE);
  private readonly store = inject(Store);
  private readonly document = inject(DOCUMENT);

  async export(now: Date = new Date()): Promise<ExportOutcome> {
    const { readReceipt } = this.storage;
    const { file, missingReceipts } = await buildExport(
      this.store.data(),
      readReceipt && ((path) => readReceipt.call(this.storage, path)),
      now,
    );
    const name = `kakeibo-export-${now.toISOString().slice(0, 10)}.json`;
    const text = JSON.stringify(file);
    const done = this.storage.exportFile
      ? await this.storage.exportFile(name, text)
      : this.download(name, text);
    return { done, missingReceipts };
  }

  /** Reads and checks the chosen file; nothing is changed yet. */
  parse(text: string): ParseResult {
    return parseExport(text);
  }

  /** What `apply` would do to the data on this device right now. */
  preview(file: ExportFile, mode: ImportMode): ImportPlan {
    return planImport(this.store.data(), file.data, mode);
  }

  /**
   * Applies the import. The plan is made again from the current data, so changes made since the
   * preview are kept. Receipts of imported transactions are stored under new names first.
   */
  async apply(file: ExportFile, mode: ImportMode): Promise<ImportOutcome> {
    const plan = this.preview(file, mode);
    const imported = new Set(plan.importedTransactionIds);
    const stored = new Map<string, string | null>();
    let lostReceipts = 0;
    const transactions = [];
    for (const tx of plan.data.transactions) {
      if (!imported.has(tx.id) || !tx.receipt) {
        transactions.push(tx);
        continue;
      }
      const key = tx.receipt;
      if (!stored.has(key)) stored.set(key, await this.storeReceipt(file, key));
      const path = stored.get(key);
      if (path) transactions.push({ ...tx, receipt: path });
      else {
        lostReceipts++;
        const { receipt: _dropped, ...rest } = tx;
        transactions.push(rest);
      }
    }
    this.store.replaceData({ ...plan.data, transactions });
    return { lostReceipts };
  }

  private async storeReceipt(file: ExportFile, key: string): Promise<string | null> {
    const receipt = file.receipts[key];
    if (!receipt || !this.storage.saveReceipt) return null;
    try {
      return await this.storage.saveReceipt(fromBase64(receipt.base64), receipt.mimeType);
    } catch {
      return null;
    }
  }

  /** Browser and desktop: a download the user can save where they like. */
  private download(name: string, text: string): boolean {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = this.document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
    return true;
  }
}
