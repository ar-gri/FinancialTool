import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  DestroyRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  model,
  output,
  viewChild,
} from '@angular/core';

export type FieldType = 'text' | 'search' | 'number' | 'password' | 'color' | 'select' | 'textarea';

let nextFieldId = 0;

/**
 * A labeled text, number, password, select or textarea control with an optional hint and error.
 *
 * The native control stays in the light DOM, so specs can still query the `input`, `select` or
 * `textarea` directly. `input` and `change` are re-emitted as outputs and their native events are
 * stopped here, so a parent's handler runs once and also hears events that do not bubble. `blur`
 * does not bubble at all, so it is an output too, as are `enter` and `escape`.
 * An element marked `fieldLabelExtra` is shown next to the label text. Select options are projected: `<app-field type="select"><option>…</option></app-field>`.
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
  readonly value = model('');
  readonly label = input('');
  readonly hint = input('');
  /** An error message; also marks the control invalid for assistive technology. */
  readonly error = input('');
  /** Marks the control invalid when the message is shown elsewhere, outside the field. */
  readonly invalid = input(false);
  /** Set on the native control, because specs and the e2e hooks look for it there. */
  readonly testId = input<string | null>(null);
  readonly ariaLabel = input<string | null>(null);
  /** Id of an element outside the field that explains the value, such as a shared error. */
  readonly describedBy = input<string | null>(null);
  /** Announces the field as required without the browser's own validation popup. */
  readonly required = input(false);
  /** Focuses the control once it is on screen, for a field that appears when the user asks for it. */
  readonly autofocus = input(false);
  readonly placeholder = input('');
  readonly disabled = input(false);
  readonly name = input<string | null>(null);
  readonly inputmode = input<string | null>(null);
  readonly autocomplete = input<string | null>(null);
  readonly enterkeyhint = input<string | null>(null);
  readonly autocapitalize = input<string | null>(null);
  readonly spellcheck = input<string | null>(null);
  readonly maxlength = input<number | null>(null);
  readonly min = input<number | string | null>(null);
  readonly max = input<number | string | null>(null);
  readonly step = input<number | string | null>(null);
  readonly rows = input<number | null>(null);

  /** The native `input` event; re-emitted here because specs and callers expect it on the host. */
  readonly inputEvent = output<Event>({ alias: 'input' });
  readonly changeEvent = output<Event>({ alias: 'change' });
  /** Native `blur` does not bubble, so it can only be heard through this output. */
  readonly blurEvent = output<FocusEvent>({ alias: 'blur' });
  readonly enter = output<KeyboardEvent>();
  readonly escape = output<KeyboardEvent>();

  private readonly control =
    viewChild.required<ElementRef<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>>(
      'control',
    );

  private readonly destroyRef = inject(DestroyRef);
  private readonly uid = nextFieldId++;
  protected readonly controlId = `app-field-control-${this.uid}`;
  protected readonly feedbackId = `app-field-feedback-${this.uid}`;
  protected readonly isInvalid = computed(() => this.invalid() || !!this.error());
  protected readonly describedByIds = computed(() => {
    const ownId = this.error() || this.hint() ? this.feedbackId : null;
    return [ownId, this.describedBy()].filter(Boolean).join(' ') || null;
  });

  constructor() {
    afterNextRender(() => {
      if (this.autofocus()) this.focus();
    });

    // Projected options appear after the select itself, so the value is applied after rendering.
    afterRenderEffect(() => {
      this.value();
      this.syncSelect();
    });

    // Options that arrive or change later (for example from an `@for`) need the value applied again.
    afterNextRender(() => {
      const element = this.nativeElement;
      if (!(element instanceof HTMLSelectElement)) return;
      const observer = new MutationObserver(() => this.syncSelect());
      observer.observe(element, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['value'],
      });
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
  }

  /**
   * Shows the option that matches the bound value. An unknown value would blank the select, so it
   * is ignored. An empty value counts only when an option with `value=""` exists; otherwise it
   * means "not bound" and the options' own `selected` state decides.
   */
  private syncSelect(): void {
    const element = this.nativeElement;
    const wanted = this.value();
    if (!(element instanceof HTMLSelectElement) || element.value === wanted) return;
    if (Array.from(element.options).some((option) => option.value === wanted))
      element.value = wanted;
  }

  /** Moves focus into the native control. */
  focus(): void {
    this.nativeElement.focus();
  }

  /** Replaces the text, for a form that clears or restores a field after handling it. */
  reset(text = ''): void {
    this.nativeElement.value = text;
    this.value.set(text);
  }

  /**
   * The native `input`, `select` or `textarea`. Read it when the live text matters more than the
   * last event, for example a value set by a password manager without an input event.
   */
  get nativeElement(): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement {
    return this.control().nativeElement;
  }

  protected onInput(event: Event): void {
    this.updateValue(event);
    this.inputEvent.emit(event);
  }

  protected onChange(event: Event): void {
    this.updateValue(event);
    this.changeEvent.emit(event);
  }

  /**
   * Native input and change events stop here and come out again as outputs. Letting them bubble as
   * well would run a parent's `(input)` handler twice.
   */
  private updateValue(event: Event): void {
    event.stopPropagation();
    this.value.set((event.target as HTMLInputElement).value);
  }
}
