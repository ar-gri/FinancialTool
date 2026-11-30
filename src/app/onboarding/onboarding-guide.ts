import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { HeaderEvents } from '../header-events';
import { Mochi } from '../mascot/mochi';
import { Onboarding } from './onboarding';

/** The first-run guide: Mochi points to the first expense, budget and import. */
@Component({
  selector: 'app-onboarding-guide',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Mochi],
  styleUrl: './onboarding-guide.css',
  templateUrl: './onboarding-guide.html',
})
export class OnboardingGuide {
  protected readonly onboarding = inject(Onboarding);
  private readonly router = inject(Router);
  private readonly headerEvents = inject(HeaderEvents);

  protected addExpense(): void {
    this.onboarding.dismiss();
    this.headerEvents.requestAddExpense();
  }

  protected go(path: string): void {
    this.onboarding.dismiss();
    void this.router.navigateByUrl(path);
  }
}
