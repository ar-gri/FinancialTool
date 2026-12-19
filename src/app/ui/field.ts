import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  input,
  model,
  viewChild,
} from '@angular/core';

export type FieldType = 'text' | 'number' | 'password' | 'select' | 'textarea';

let nextFieldId = 0;

/**
 * A labeled text, number, password, select or textarea control with an optional hint and error.
 *
 * The native control stays in the light DOM, so `input`, `change`, `blur` and key events bubble to
 * the `app-field` host and specs can still query the `input`, `select` or `textarea` directly.
 * Select options are projected: `<app-field type="select"><option>…</option></app-field>`.
 */
@Component({
  selector: 'app-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './field.css',
  templateUrl: './field.html',
})
export class Field {
  readonly type = input<FieldType>('text');
  /** `bare` drops the label and the card look, for a control that sits inside another layout. */
  readonly variant = input<'labeled' | 'bare'>('labeled');
  readonly value = model<string | number>('');
  readonly label = input('');
  readonly hint = input('');
  /** An error message; also marks the control invalid for assistive technology. */
  readonly error = input('');
  /** Set on the native control, because specs and the e2e hooks look for it there. */
  readonly testId = input<string | null>(null);
  readonly ariaLabel = input<string | null>(null);
  readonly placeholder = input('');
  readonly disabled = input(false);
  readonly name = input<string | null>(null);
  readonly inputmode = input<string | null>(null);
  readonly autocomplete = input<string | null>(null);
  readonly enterkeyhint = input<string | null>(null);
  readonly maxlength = input<number | null>(null);
  readonly min = input<number | string | null>(null);
  readonly max = input<number | string | null>(null);
  readonly step = input<number | string | null>(null);
  readonly rows = input<number | null>(null);

  private readonly control = viewChild<ElementRef<HTMLInputElement | HTMLSelectElement>>('control');

  protected readonly feedbackId = `app-field-feedback-${nextFieldId++}`;
  protected readonly describedBy = computed(() =>
    this.error() || this.hint() ? this.feedbackId : null,
  );

  constructor() {
    // Projected options appear after the select itself, so the value is applied after rendering.
    afterRenderEffect(() => {
      const wanted = String(this.value());
      const element = this.control()?.nativeElement;
      if (!(element instanceof HTMLSelectElement) || element.value === wanted) return;
      // An unknown value would blank the select; keep what the options say instead.
      if (Array.from(element.options).some((option) => option.value === wanted))
        element.value = wanted;
    });
  }

  /** Moves focus into the native control. */
  focus(): void {
    this.control()?.nativeElement.focus();
  }

  /** The native `input`, `select` or `textarea`, for callers that need selection or measuring. */
  get nativeElement(): HTMLInputElement | HTMLSelectElement | undefined {
    return this.control()?.nativeElement;
  }

  protected sync(event: Event): void {
    this.value.set((event.target as HTMLInputElement | HTMLSelectElement).value);
  }
}
