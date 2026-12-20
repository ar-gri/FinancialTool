import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { DragSpeed, sheetDragOffset, shouldCloseSheet } from '../swipe';

/** Everything the Tab key can land on inside the panel. */
const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/**
 * Open dialogs, oldest first. Only the last one reacts to Escape on the document, so stacked
 * layers close one at a time.
 */
const openDialogs: Dialog[] = [];

/**
 * The one modal shell of the app: backdrop, focus trap, Escape, swipe-down to close and the
 * `role="dialog"` markup that back navigation and the swipe/pull-refresh guards look for.
 * The content goes into the slot; every request to close is reported through `closed`, and the
 * owner decides whether to obey (for example while a save runs).
 *
 * Variants: `center` is a card in the middle, `sheet` a bottom sheet, `adaptive` a card on the
 * desktop and a bottom sheet on the phone, `fullscreen` fills the screen and treats any tap as a
 * tap on the backdrop. With `modal` off the dialog is only the labelled region: no backdrop,
 * no focus trap, no autofocus, and Escape stays with the owner.
 *
 * Size and look are set from outside with CSS variables on `app-dialog`: `--dialog-width`,
 * `--dialog-height`, `--dialog-padding`, `--dialog-radius`, `--dialog-gap`, `--dialog-z`,
 * `--dialog-border-color` and `--dialog-backdrop`.
 */
@Component({
  selector: 'app-dialog',
  styleUrl: './dialog.css',
  templateUrl: './dialog.html',
  host: { '(document:keydown.escape)': 'onDocumentEscape()' },
})
export class Dialog {
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  /** Accessible name when the dialog has no visible title to point `labelledBy` at. */
  readonly label = input<string | null>(null);
  readonly labelledBy = input<string | null>(null);
  readonly describedBy = input<string | null>(null);
  readonly variant = input<'center' | 'sheet' | 'adaptive' | 'fullscreen'>('center');
  readonly role = input<'dialog' | 'alertdialog'>('dialog');
  readonly modal = input(true);
  readonly dismissOnBackdrop = input(true);
  /** Off for dialogs that Escape and the Android back button must not close. */
  readonly dismissOnEscape = input(true);
  /** Dragging the panel down closes it, as the More sheet does. */
  readonly swipeToClose = input(false);
  readonly testid = input<string | null>(null);
  readonly backdropTestid = input<string | null>(null);
  /** The user asked to close: Escape, a tap on the backdrop or a swipe down. */
  readonly closed = output<void>();

  /** Pixels the panel is dragged down while a finger holds it. */
  protected readonly drag = signal(0);
  protected readonly dragging = signal(false);
  private dragStartY: number | null = null;
  private readonly dragSpeed = new DragSpeed();
  private readonly previousFocus = document.activeElement as HTMLElement | null;

  constructor() {
    openDialogs.push(this);
    afterNextRender(() => this.focusFirst());
    inject(DestroyRef).onDestroy(() => {
      openDialogs.splice(openDialogs.indexOf(this), 1);
      // The trigger that opened the dialog gets focus back, so keyboard users keep their place.
      if (this.modal() && this.previousFocus?.isConnected) this.previousFocus.focus();
    });
  }

  /** Escape anywhere on the page closes the topmost modal dialog, even when focus is outside it. */
  protected onDocumentEscape(): void {
    if (
      this.modal() &&
      this.dismissOnEscape() &&
      openDialogs.filter((d) => d.modal()).at(-1) === this
    )
      this.closed.emit();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.modal() && this.dismissOnEscape()) {
      // Stopped here so a dialog on top of another one does not close the one below as well.
      event.stopPropagation();
      this.closed.emit();
    } else if (event.key === 'Tab' && this.modal()) {
      this.keepFocusInside(event);
    }
  }

  protected onBackdropClick(event: MouseEvent): void {
    if (this.dismissOnBackdrop() && event.target === event.currentTarget) this.closed.emit();
  }

  /** On a fullscreen dialog the content is the whole screen, so a tap anywhere dismisses. */
  protected onPanelClick(): void {
    if (this.variant() === 'fullscreen' && this.dismissOnBackdrop()) this.closed.emit();
  }

  protected onTouchStart(event: TouchEvent): void {
    if (!this.swipeToClose()) return;
    // A scrolled panel keeps the gesture for scrolling.
    const canDrag = event.touches.length === 1 && !this.isScrolled(event.target);
    this.dragStartY = canDrag ? event.touches[0].clientY : null;
    if (canDrag) this.dragSpeed.start(event.touches[0].clientY, event.timeStamp);
    this.drag.set(0);
  }

  protected onTouchMove(event: TouchEvent): void {
    if (this.dragStartY === null) return;
    const dy = event.touches[0].clientY - this.dragStartY;
    if (this.isScrolled(event.target) || (dy < 0 && !this.dragging())) {
      this.resetDrag();
      return;
    }
    this.dragSpeed.move(event.touches[0].clientY, event.timeStamp);
    this.dragging.set(true);
    this.drag.set(sheetDragOffset(dy));
  }

  protected onTouchEnd(event?: TouchEvent): void {
    const speed = this.dragSpeed.at(event?.timeStamp ?? 0);
    const close = this.dragging() && shouldCloseSheet(this.drag(), speed);
    this.resetDrag();
    if (close) this.closed.emit();
  }

  /** Whether the touched element or one of its ancestors up to the panel is scrolled down. */
  private isScrolled(target: EventTarget | null): boolean {
    const panel = this.panel().nativeElement;
    for (let el = target as Element | null; el && panel.contains(el); el = el.parentElement) {
      if (el.scrollTop > 0) return true;
    }
    return false;
  }

  private resetDrag(): void {
    this.dragStartY = null;
    this.dragging.set(false);
    this.drag.set(0);
  }

  /** Moves focus into a modal dialog, unless the owner already put it somewhere inside. */
  private focusFirst(): void {
    const panel = this.panel().nativeElement;
    if (!this.modal() || panel.contains(document.activeElement)) return;
    (panel.querySelector<HTMLElement>(FOCUSABLE) ?? panel).focus();
  }

  /** Tab wraps from the last control to the first and back, so focus cannot leave the dialog. */
  private keepFocusInside(event: KeyboardEvent): void {
    const panel = this.panel().nativeElement;
    const controls = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
    const first = controls[0];
    const last = controls.at(-1);
    if (!first || !last) {
      event.preventDefault();
      return;
    }
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }
}
