import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { FilePicker } from './file-picker';

@Component({
  imports: [FilePicker],
  template: `<app-file-picker accept=".csv" testId="in" (changed)="got = $event"
    >Pick</app-file-picker
  >`,
})
class Host {
  got: File[] = [];
}

describe('FilePicker', () => {
  function setup() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    return { fixture, input };
  }

  it('projects the label and sets accept and test id', () => {
    const { fixture, input } = setup();
    expect(fixture.nativeElement.textContent).toContain('Pick');
    expect(input.getAttribute('accept')).toBe('.csv');
    expect(input.getAttribute('data-testid')).toBe('in');
  });

  it('emits the chosen files', () => {
    const { fixture, input } = setup();
    const file = new File(['x'], 'a.csv');
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    expect(fixture.componentInstance.got).toEqual([file]);
  });

  it('emits nothing when no file was chosen', () => {
    const { fixture, input } = setup();
    Object.defineProperty(input, 'files', { value: [], configurable: true });
    input.dispatchEvent(new Event('change'));
    expect(fixture.componentInstance.got).toEqual([]);
  });
});
