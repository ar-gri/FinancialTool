import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Mochi, MochiArms, MochiMood } from './mochi';

@Component({
  imports: [Mochi],
  template: `<app-mochi [size]="size()" [mood]="mood()" [arms]="arms()" />`,
})
class Host {
  size = signal(100);
  mood = signal<MochiMood>('happy');
  arms = signal<MochiArms>('down');
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const el = fixture.nativeElement.querySelector('app-mochi') as HTMLElement;
  return { fixture, el };
}

describe('Mochi', () => {
  it('scales with size', async () => {
    const { fixture, el } = await render();
    fixture.componentInstance.size.set(160);
    await fixture.whenStable();
    expect(el.style.width).toBe('160px');
    expect(el.style.fontSize).toBe('1.6px');
  });

  it('exposes mood as an attribute', async () => {
    const { fixture, el } = await render();
    expect(el.getAttribute('data-mood')).toBe('happy');
    fixture.componentInstance.mood.set('worried');
    await fixture.whenStable();
    expect(el.getAttribute('data-mood')).toBe('worried');
  });

  it('raises both arms with the up pose', async () => {
    const { fixture, el } = await render();
    expect(el.querySelectorAll('.arm.up').length).toBe(0);
    fixture.componentInstance.arms.set('up');
    await fixture.whenStable();
    expect(el.querySelectorAll('.arm.up').length).toBe(2);
  });
});
