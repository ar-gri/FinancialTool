import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Tag, TagTone } from './tag';

@Component({
  imports: [Tag],
  template: `<app-tag [tone]="tone">Paused</app-tag>`,
})
class Host {
  tone: TagTone = 'neutral';
}

describe('Tag', () => {
  it('shows the projected text and the neutral tone', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const tag: HTMLElement = fixture.nativeElement.querySelector('app-tag');
    expect(tag.textContent?.trim()).toBe('Paused');
    expect(tag.dataset['tone']).toBe('neutral');
  });

  it('reflects the chosen tone', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.tone = 'danger';
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-tag').dataset['tone']).toBe('danger');
  });
});
