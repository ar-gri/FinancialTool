import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Field } from './field';

@Component({
  imports: [Field],
  template: `
    <app-field
      label="Name"
      hint="Shown on the card"
      [error]="error()"
      testId="name"
      [(value)]="name"
      (input)="inputs = inputs + 1"
      (enter)="entered = entered + 1"
    />
    <app-field type="select" label="Kind" testId="kind" [(value)]="kind">
      <option value="a">A</option>
      <option value="b">B</option>
    </app-field>
    <app-field type="textarea" testId="note" [rows]="3" />
    <app-field variant="bare" ariaLabel="Search" testId="search" />
  `,
})
class Host {
  readonly name = signal('Rent');
  readonly kind = signal('b');
  readonly error = signal('');
  inputs = 0;
  entered = 0;
}

@Component({
  imports: [Field],
  template: `
    <app-field type="select" [(value)]="kind">
      <option value="">None</option>
      <option value="x">X</option>
    </app-field>
  `,
})
class EmptyOptionHost {
  readonly kind = signal('x');
}

@Component({
  imports: [Field],
  template: `
    <app-field type="select" [(value)]="kind">
      @for (option of options(); track option) {
        <option [value]="option">{{ option }}</option>
      }
    </app-field>
  `,
})
class LateOptionsHost {
  readonly kind = signal('b');
  readonly options = signal<string[]>([]);
}

@Component({
  imports: [Field],
  template: `<app-field type="color" variant="bare" testId="swatch" [(value)]="color" />`,
})
class ColorHost {
  readonly color = signal('#ee7a9b');
}

function render() {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  return { fixture, host: fixture.componentInstance, root };
}

describe('Field', () => {
  it('puts the test id on the native control only', () => {
    const { root } = render();
    expect(root.querySelectorAll('[data-testid="name"]')).toHaveLength(1);
    expect(root.querySelector('[data-testid="name"]')?.tagName).toBe('INPUT');
    expect(root.querySelector('app-field')?.hasAttribute('data-testid')).toBe(false);
  });

  it('shows the label and the initial value', () => {
    const { root } = render();
    expect(root.querySelector('.label')?.textContent).toBe('Name');
    expect(root.querySelector<HTMLInputElement>('input')?.value).toBe('Rent');
  });

  it('writes typed text back to the bound value and emits the input event once', () => {
    const { fixture, host, root } = render();
    const input = root.querySelector<HTMLInputElement>('[data-testid="name"]')!;
    input.value = 'Gym';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(host.name()).toBe('Gym');
    expect(host.inputs).toBe(1);
  });

  it('emits input and enter for events that do not bubble', () => {
    const { host, root } = render();
    const input = root.querySelector<HTMLInputElement>('[data-testid="name"]')!;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(host.inputs).toBe(1);
    expect(host.entered).toBe(1);
  });

  it('shows the hint, then replaces it with an error that marks the control invalid', () => {
    const { fixture, host, root } = render();
    expect(root.querySelector('.hint')?.textContent).toBe('Shown on the card');
    host.error.set('Required');
    fixture.detectChanges();
    const input = root.querySelector('[data-testid="name"]')!;
    expect(root.querySelector('.hint')).toBeNull();
    expect(root.querySelector('.error')?.textContent).toBe('Required');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')).toBe(root.querySelector('.error')?.id);
  });

  it('selects the option that matches the bound value', () => {
    const { root } = render();
    expect(root.querySelector<HTMLSelectElement>('select')?.value).toBe('b');
  });

  it('writes the chosen option back to the bound value', () => {
    const { fixture, host, root } = render();
    const select = root.querySelector<HTMLSelectElement>('select')!;
    select.value = 'a';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
    expect(host.kind()).toBe('a');
  });

  it('keeps hint and error outside the label and links the label to the control', () => {
    const { fixture, host, root } = render();
    host.error.set('Required');
    fixture.detectChanges();
    const input = root.querySelector('[data-testid="name"]')!;
    const label = root.querySelector('label.label')!;
    expect(label.getAttribute('for')).toBe(input.id);
    expect(label.textContent).toBe('Name');
    expect(label.contains(root.querySelector('.error'))).toBe(false);
    expect(root.querySelector('.error')?.closest('label')).toBeNull();
  });

  it('applies an empty bound value when an empty option exists', () => {
    const fixture = TestBed.createComponent(EmptyOptionHost);
    fixture.detectChanges();
    const select = (fixture.nativeElement as HTMLElement).querySelector('select')!;
    expect(select.value).toBe('x');
    fixture.componentInstance.kind.set('');
    fixture.detectChanges();
    expect(select.value).toBe('');
  });

  it('applies the bound value to options that arrive later', async () => {
    const fixture = TestBed.createComponent(LateOptionsHost);
    fixture.detectChanges();
    const select = (fixture.nativeElement as HTMLElement).querySelector('select')!;
    fixture.componentInstance.options.set(['a', 'b']);
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    expect(select.value).toBe('b');
  });

  it('renders a textarea with the requested rows', () => {
    const { root } = render();
    expect(root.querySelector('textarea')?.getAttribute('rows')).toBe('3');
  });

  it('omits the label text in the bare variant and keeps the aria label', () => {
    const { root } = render();
    const search = root.querySelector('[data-testid="search"]')!;
    expect(search.getAttribute('aria-label')).toBe('Search');
    expect(search.closest('.field')?.classList.contains('bare')).toBe(true);
  });

  it('renders a color input and writes the picked color back to the model', () => {
    const fixture = TestBed.createComponent(ColorHost);
    fixture.detectChanges();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('[data-testid="swatch"]');
    expect(input.type).toBe('color');
    expect(input.value).toBe('#ee7a9b');
    input.value = '#112233';
    input.dispatchEvent(new Event('input'));
    expect(fixture.componentInstance.color()).toBe('#112233');
  });
});
