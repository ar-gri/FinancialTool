import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  input,
} from '@angular/core';

export type ButtonVariant = 'primary' | 'ghost' | 'danger' | 'link' | 'chip' | 'icon' | 'step';
export type ButtonType = 'button' | 'submit' | 'reset';

/**
 * The app's one button. It is an attribute component (`<button appButton variant="primary">`), so the
 * element stays a real `<button>`: forms, `disabled`, focus and `data-testid` work as before.
 * Without a `variant` the button has no look of its own and the feature styles it (cards, cells, tabs).
 */
@Component({
  selector: 'button[appButton]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // None: the host is the button in the parent's template, so the parent's classes must merge with ours.
  encapsulation: ViewEncapsulation.None,
  templateUrl: './button.html',
  styleUrl: './button.css',
  host: {
    '[class]': 'variantClass()',
    // A forgotten type would submit the surrounding form, so the safe default is "button".
    '[attr.type]': 'type()',
  },
})
export class Button {
  readonly variant = input<ButtonVariant | null>(null);
  readonly type = input<ButtonType>('button');

  protected readonly variantClass = computed(() => {
    const variant = this.variant();
    return variant ? `app-button app-button--${variant}` : 'app-button';
  });
}
