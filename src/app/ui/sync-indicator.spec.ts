import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ComdirectSync } from '../comdirect/comdirect-sync';
import { SyncService } from '../sync/sync-service';
import { SyncIndicator } from './sync-indicator';

function render() {
  const bank = signal(false);
  const drive = signal(false);
  TestBed.configureTestingModule({
    providers: [
      { provide: ComdirectSync, useValue: { syncing: bank } },
      { provide: SyncService, useValue: { syncing: drive } },
    ],
  });
  const fixture = TestBed.createComponent(SyncIndicator);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const shown = () => el.querySelector('[data-testid="sync-indicator"]') !== null;
  return { fixture, bank, drive, shown };
}

describe('SyncIndicator', () => {
  it('is hidden while nothing syncs', () => {
    expect(render().shown()).toBe(false);
  });

  it('shows while comdirect syncs and disappears when it is done', () => {
    const { fixture, bank, shown } = render();
    bank.set(true);
    fixture.detectChanges();
    expect(shown()).toBe(true);
    bank.set(false);
    fixture.detectChanges();
    expect(shown()).toBe(false);
  });

  it('shows while the Google Drive sync runs', () => {
    const { fixture, drive, shown } = render();
    drive.set(true);
    fixture.detectChanges();
    expect(shown()).toBe(true);
  });
});
