import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { HeaderEvents } from '../header-events';
import { TPipe } from '../i18n/t.pipe';
import { Mochi } from '../mascot/mochi';
import { Onboarding } from './onboarding';

/** The first-run guide: Mochi points to the first expense, budget and import. */
@Component({
  selector: 'app-onboarding-guide',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Mochi, TPipe],
  styleUrl: './onboarding-guide.css',
  templateUrl: './onboarding-guide.html',
})
export class OnboardingGuide {
  protected readonly onboarding = inject(Onboarding);
  private readonly title = viewChild<ElementRef<HTMLElement>>('title');
  private readonly router = inject(Router);
  private readonly headerEvents = inject(HeaderEvents);

  constructor() {
    // Moves keyboard focus into the guide when it opens, so Escape works and screen readers announce it.
    afterRenderEffect(() => this.title()?.nativeElement.focus());
  }

  protected addExpense(): void {
    this.onboarding.dismiss();
    this.headerEvents.requestAddExpense();
  }

  protected go(path: string): void {
    this.onboarding.dismiss();
    void this.router.navigateByUrl(path);
  }
}
