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
   * Applies the import. Receipts of the transactions to import are stored under new names first.
   * The plan is then made again from the data as it is by then and applied in the same tick, so
   * changes made while the receipts were written (a sync, an edit) are kept.
   */
  async apply(file: ExportFile, mode: ImportMode): Promise<ImportOutcome> {
    const keys = new Set<string>();
    const first = this.preview(file, mode);
    const wanted = new Set(first.importedTransactionIds);
    for (const tx of first.data.transactions) {
      if (wanted.has(tx.id) && tx.receipt) keys.add(tx.receipt);
    }
    const stored = new Map<string, string | null>();
    for (const key of keys) stored.set(key, await this.storeReceipt(file, key));

    const plan = this.preview(file, mode);
    const imported = new Set(plan.importedTransactionIds);
    let lostReceipts = 0;
    const transactions = plan.data.transactions.map((tx) => {
      if (!imported.has(tx.id) || !tx.receipt) return tx;
      const path = stored.get(tx.receipt);
      if (path) return { ...tx, receipt: path };
      lostReceipts++;
      const { receipt: _dropped, ...rest } = tx;
      return rest;
    });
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
    // Revoked later: some browsers cancel the download when the URL goes away at once.
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return true;
  }
}
