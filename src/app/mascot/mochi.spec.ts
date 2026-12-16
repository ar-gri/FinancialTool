import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Mochi, MochiArms, MochiMood } from './mochi';

@Component({
  imports: [Mochi],
  template: `<app-mochi
    [size]="size()"
    [mood]="mood()"
    [arms]="arms()"
    [head]="head()"
    [face]="face()"
    [neck]="neck()"
    [body]="body()"
  />`,
})
class Host {
  size = signal(100);
  mood = signal<MochiMood>('happy');
  arms = signal<MochiArms>('down');
  head = signal<string | null>(null);
  face = signal<string | null>(null);
  neck = signal<string | null>(null);
  body = signal<string | null>(null);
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

  const overlays: [slot: 'head' | 'face' | 'neck' | 'body', item: string, selector: string][] = [
    ['head', 'hachimaki', '.hachi-band'],
    ['head', 'kasa', '.kasa-fill'],
    ['head', 'crown', '.crown-fill'],
    ['face', 'mask', '.mask-fill'],
    ['neck', 'bell', '.bell-body'],
    ['body', 'lantern', '.lantern-body'],
    ['face', 'glasses', '.lens'],
    ['neck', 'scarf', '.scarf-band'],
    ['neck', 'bowtie', '.bow-knot'],
    ['head', 'partyhat', '.party-fill'],
    ['face', 'sunglasses', '.shade'],
    ['neck', 'medal', '.medal-disc'],
    ['body', 'xmas-hoodie', '.dog-body'],
  ];

  it.each(overlays)('draws %s item %s', async (slot, item, selector) => {
    const { fixture, el } = await render();
    expect(el.querySelector(selector)).toBeNull();
    fixture.componentInstance[slot].set(item);
    await fixture.whenStable();
    expect(el.querySelector(selector)).not.toBeNull();
  });

  it('draws nothing for null or unknown items', async () => {
    const { fixture, el } = await render();
    const before = el.querySelectorAll('.part').length;
    fixture.componentInstance.head.set('unknown');
    fixture.componentInstance.neck.set('crown');
    await fixture.whenStable();
    expect(el.querySelectorAll('.part').length).toBe(before);
  });
});
