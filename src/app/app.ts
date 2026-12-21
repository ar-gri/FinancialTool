import { Component, DestroyRef, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { NAV_ENTRIES, NAV_GROUPS } from './nav';
import { SyncService } from './sync/sync-service';
import { Language } from './data/model';
import { monthKeyOf } from './data/month';
import { Store } from './data/store';
import { I18n } from './i18n/i18n';
import { TPipe } from './i18n/t.pipe';
import { Game } from './game/game';
import { goldBalance } from './game/gold';
import { HeaderEvents } from './header-events';
import { ThemeService } from './theme';
import { CHEER_DURATION_MS, GameEvents } from './mascot/game-events';
import { ExpenseMoment, MOMENT_MS } from './mascot/expense-moment';
import { Mochi } from './mascot/mochi';
import { cheerMessage, mochiMessage, MochiMessage } from './mascot/mochi-message';
import { LockScreen } from './lock/lock-screen';
import { LockSettings } from './lock/lock-settings';
import { AppLock } from './lock/app-lock';
import { Onboarding } from './onboarding/onboarding';
import { OnboardingGuide } from './onboarding/onboarding-guide';
import { ReflectionDialog } from './reflection/reflection-dialog';
import { ReflectionHistory } from './reflection/reflection-history';
import { ReflectionFlow } from './reflection/reflection-flow';
import { ResetControl } from './reset/reset-control';
import { AddExpenseDialog } from './transactions/add-expense-dialog';
import { UpdateNotice } from './update/update-notice';
import { Updater } from './update/updater';
import { ComdirectNotice } from './comdirect/comdirect-notice';
import {
  canStartSwipe,
  sheetDragOffset,
  shouldCloseSheet,
  shouldOpenSheet,
  sheetLiftOffset,
  startsSheetLift,
  DragSpeed,
  lockAxis,
  swipeDirection,
  swipeNeighbour,
  TAB_PATHS,
} from './swipe';
import { MonthPicker } from './ui/month-picker';
import { PageHeader } from './ui/page-header';
import { Field } from './ui/field';
import { Icon } from './ui/icon';
import { isHapticTarget, setHapticsEnabled, tapHaptic } from './ui/haptics';
import { setSoundEnabled } from './ui/sounds';
import { SaveErrorNotice } from './data/save-error-notice';
import { SyncIndicator } from './ui/sync-indicator';
import {
  canStartPull,
  isPull,
  PULL_PATHS,
  PULL_THRESHOLD,
  pullOffset,
  PullRefresh,
  PullState,
} from './ui/pull-refresh';
import { ComdirectSync } from './comdirect/comdirect-sync';
import { CelebrationOverlay } from './mascot/celebration';
import { UndoSnackbar } from './ui/undo-snackbar';
import { QUICK_ADD, type ShortcutTarget } from './platform/quick-add';
import { BackNavigation } from './platform/back-navigation';
import { Button } from './ui/button';
import { Stepper } from './ui/stepper';
import { Toggle } from './ui/toggle';

/** How long the +N XP badge stays visible. */
const GOLD_GAIN_MS = 1800;

/** How long a new view's blocks fade up: the longest delay (0.16 s) plus the animation (0.35 s), with margin. */
export const VIEW_ENTER_MS = 600;

@Component({
  imports: [
    Toggle,
    Field,
    Button,
    Stepper,
    Icon,
    AddExpenseDialog,
    ExpenseMoment,
    LockScreen,
    LockSettings,
    Mochi,
    MonthPicker,
    PageHeader,
    OnboardingGuide,
    ReflectionDialog,
    ReflectionHistory,
    RouterLink,
    RouterLinkActive,
    ResetControl,
    RouterOutlet,
    SaveErrorNotice,
    SyncIndicator,
    PullRefresh,
    TPipe,
    UndoSnackbar,
    CelebrationOverlay,
    UpdateNotice,
    ComdirectNotice,
  ],
  host: { '(document:click)': 'onDocumentClick($event)' },
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  /** Entries that the phone tab bar already offers; the More sheet hides them. */
  protected readonly tabPaths = TAB_PATHS;
  protected readonly navEntries = NAV_ENTRIES.filter(
    (entry) => !entry.needsSync || inject(SyncService).available,
  );
  /** Entries with a phone tab; they lead the desktop sidebar and stay hidden in the phone sheet. */
  protected readonly tabEntries = this.navEntries.filter((entry) => TAB_PATHS.includes(entry.path));
  /** Entries behind More under their heading; a group left empty is dropped. */
  protected readonly navGroups = NAV_GROUPS.map((group) => ({
    label: group.label,
    entries: this.navEntries
      .filter((entry) => group.paths.includes(entry.path))
      .sort((a, b) => group.paths.indexOf(a.path) - group.paths.indexOf(b.path)),
  })).filter((group) => group.entries.length > 0);
  protected readonly theme = inject(ThemeService);
  protected readonly i18n = inject(I18n);
  protected readonly languages: readonly Language[] = ['en', 'de'];
  protected readonly themeLabel = computed(() => this.i18n.t(`theme.${this.theme.preference()}`));
  protected readonly onboarding = inject(Onboarding);
  protected readonly reflection = inject(ReflectionFlow);
  protected readonly lock = inject(AppLock);
  private readonly updater = inject(Updater);
  /** The lock screen or a running update: the app behind must not react to taps or focus. */
  protected readonly shellInert = computed(() => this.lock.blocked() || this.updater.blocking());
  protected readonly themeIcon = computed(
    () => ({ system: 'monitor', light: 'sun', dark: 'moon' })[this.theme.preference()],
  );

  private readonly router = inject(Router);
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  private readonly entry = computed(() => {
    const path = this.router.parseUrl(this.url()).root.children['primary']?.segments[0]?.path;
    return NAV_ENTRIES.find((entry) => entry.path === path);
  });

  protected readonly viewTitle = computed(() => {
    const title = this.entry()?.title;
    return title ? this.i18n.t(title) : '';
  });
  /** The phone "More" sheet holds the entries that have no tab of their own. */
  protected readonly moreOpen = signal(false);
  /** Phone sheet: false shows navigation, true shows settings (and Reset). */
  protected readonly settingsOpen = signal(false);
  protected readonly moreActive = computed(
    () => this.moreOpen() || (!!this.entry() && !TAB_PATHS.includes(this.entry()!.path)),
  );
  /** Whether an owned wardrobe item has not been looked at yet. */
  protected readonly hasNewItems = computed(() => (this.store.game().newItems?.length ?? 0) > 0);
  protected readonly showMonthSwitcher = computed(() => this.entry()?.usesMonth ?? false);

  protected readonly store = inject(Store);
  protected readonly hapticsOn = computed(() => this.store.settings().haptics !== false);
  private readonly hapticsSync = effect(() => setHapticsEnabled(this.hapticsOn()));
  protected readonly soundOn = computed(() => this.store.settings().sound === true);
  private readonly soundSync = effect(() => setSoundEnabled(this.soundOn()));
  /** Injected so its effect keeps streak, quests and badges current. */
  protected readonly game = inject(Game);
  protected readonly headerEvents = inject(HeaderEvents);

  /** Gold the user can spend, shown in the header chip. */
  protected readonly gold = computed(() => goldBalance(this.store.game()));
  /** Gold of the latest gain while the +N badge shows, otherwise null. */
  protected readonly goldGain = signal<number | null>(null);
  private goldPrev: number | null = null;
  private goldGainTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly isCurrentMonth = computed(
    () => this.store.selectedMonth() === monthKeyOf(new Date()),
  );

  protected showCurrentMonth(): void {
    this.store.selectMonth(monthKeyOf(new Date()));
  }

  private readonly gameEvents = inject(GameEvents);
  private readonly cheerMs = inject(CHEER_DURATION_MS);
  private readonly cheer = signal<MochiMessage | null>(null);
  private cheerTimer: ReturnType<typeof setTimeout> | undefined;
  /** True for a moment after an expense was saved; Mochi hops while it lasts. */
  protected readonly hopping = signal(false);
  private hopTimer: ReturnType<typeof setTimeout> | undefined;

  /** The cheer after a game event while it lasts, otherwise the message of the current view. */
  protected readonly bubble = computed<MochiMessage>(
    () =>
      this.cheer() ??
      mochiMessage(
        this.entry()?.path,
        this.store.data(),
        this.store.selectedMonth(),
        new Date(),
        (key, params) => this.i18n.t(key, params),
      ),
  );
  private swipeStart: { x: number; y: number } | null = null;
  /** Axis the current drag locked to; a vertical drag never becomes a horizontal view swipe. */
  private swipeAxis: 'x' | 'y' | null = null;
  private pullStart: { x: number; y: number } | null = null;
  /** The scroll container of the current pull candidate, to notice that it scrolled meanwhile. */
  private pullScroller: Element | null = null;
  private pullTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly bank = inject(ComdirectSync);
  /** Height in px of the pull-to-refresh strip. */
  protected readonly pullHeight = signal(0);
  protected readonly pullState = signal<PullState>('idle');
  protected readonly pulling = signal(false);
  protected readonly pullResult = signal('');
  protected readonly pullLabel = computed(() => {
    switch (this.pullState()) {
      case 'ready':
        return this.i18n.t('pull.release');
      case 'syncing':
        return this.i18n.t('pull.syncing');
      case 'done':
        return this.pullResult();
      default:
        return this.i18n.t('pull.pull');
    }
  });
  protected readonly pullDetail = computed(() => {
    if (this.pullState() === 'syncing' || this.pullState() === 'done') return '';
    const at = this.bank.lastSyncAt();
    return at === null
      ? this.i18n.t('pull.neverSynced')
      : this.i18n.t('pull.lastSync', {
          time: new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        });
  });

  /** Horizontal offset in px of the view while a finger drags it. */
  protected readonly dragX = signal(0);
  protected readonly dragging = signal(false);
  /** Side the new view slides in from after a swipe: `1` from the right, `-1` from the left. */
  protected readonly slideFrom = signal<-1 | 0 | 1>(0);
  /**
   * True only while a new view fades up. The fade-up gives each block a transform and opacity,
   * which traps a `position: fixed` dialog opened later in that block (under the header and tab
   * bar, sized to the block). So blocks added after the view appeared must not get it.
   */
  protected readonly viewEntering = signal(false);
  private viewEnterTimer: ReturnType<typeof setTimeout> | undefined;

  protected onViewActivate(): void {
    this.viewEntering.set(true);
    clearTimeout(this.viewEnterTimer);
    this.viewEnterTimer = setTimeout(() => this.viewEntering.set(false), VIEW_ENTER_MS);
  }

  protected onTouchStart(event: TouchEvent): void {
    const touch = event.touches[0];
    const main = event.currentTarget as Element;
    const phone =
      event.touches.length === 1 &&
      !this.moreOpen() &&
      !this.lock.blocked() &&
      !!window.matchMedia?.('(max-width: 1023.98px)')?.matches;
    const eligible = phone && canStartSwipe(event.target, main);
    this.swipeStart = eligible && touch ? { x: touch.clientX, y: touch.clientY } : null;
    this.swipeAxis = null;
    this.slideFrom.set(0);
    const canPull =
      phone &&
      this.pullState() === 'idle' &&
      this.bank.available() &&
      PULL_PATHS.includes(this.entry()?.path ?? '') &&
      main.scrollTop <= 0 &&
      canStartPull(event.target, main);
    this.pullStart = canPull && touch ? { x: touch.clientX, y: touch.clientY } : null;
    this.pullScroller = this.pullStart ? main : null;
  }

  /**
   * Grows the strip while a downward drag starts at the top of the view. It only takes over a
   * mostly vertical drag, so the horizontal view swipe never competes with it.
   */
  private onPullMove(touch: Touch): boolean {
    const start = this.pullStart;
    if (!start) return false;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (!this.pulling()) {
      // The view moved since the touch began (momentum scroll, or it scrolled back up to the
      // top under the finger): that is a scroll, never a pull.
      if ((this.pullScroller?.scrollTop ?? 0) > 0) {
        this.pullStart = null;
        return false;
      }
      if (!isPull(dx, dy)) {
        // A horizontal or upward drag is not a pull; leave it to the swipe and the scroll.
        if (Math.abs(dx) >= 10 || dy < -10) this.pullStart = null;
        return false;
      }
      this.pulling.set(true);
      this.swipeStart = null;
      this.pullState.set('pulling');
    }
    // Belt and braces next to the `.pulling` overflow lock: the pulled view stays at its top.
    if (this.pullScroller) this.pullScroller.scrollTop = 0;
    const offset = pullOffset(dy);
    this.pullHeight.set(offset);
    this.pullState.set(offset >= PULL_THRESHOLD ? 'ready' : 'pulling');
    return true;
  }

  private endPull(): boolean {
    this.pullStart = null;
    if (!this.pulling()) return false;
    this.pulling.set(false);
    if (this.pullState() === 'ready') void this.refreshBank();
    else this.resetPull();
    return true;
  }

  private resetPull(): void {
    clearTimeout(this.pullTimer);
    this.pullState.set('idle');
    this.pullHeight.set(0);
    this.pullResult.set('');
  }

  /** Runs a bank sync for the pull gesture and shows its result for a moment. */
  protected async refreshBank(): Promise<void> {
    tapHaptic();
    this.pullState.set('syncing');
    this.pullHeight.set(PULL_THRESHOLD);
    const before = this.bank.lastSyncAt();
    await this.bank.sync();
    const at = this.bank.lastSyncAt();
    const result = at !== before ? this.bank.lastResult() : null;
    const count = result ? result.purchases + result.deposits : 0;
    if (this.bank.needsSignIn()) this.pullResult.set(this.i18n.t('pull.signIn'));
    else if (this.bank.error()) this.pullResult.set(this.i18n.t('pull.failed'));
    else if (count > 0) {
      this.pullResult.set(this.i18n.t(count === 1 ? 'pull.newOne' : 'pull.newMany', { count }));
    } else this.pullResult.set(this.i18n.t('pull.upToDate'));
    this.pullState.set('done');
    this.pullTimer = setTimeout(() => this.resetPull(), 2000);
  }

  /** Moves the view with the finger; it resists where no neighbouring tab exists. */
  protected onTouchMove(event: TouchEvent): void {
    const start = this.swipeStart;
    const touch = event.touches[0];
    if (touch && this.onPullMove(touch)) {
      // Pull then up in one motion: without this the browser also scrolls the page under the strip.
      if (event.cancelable) event.preventDefault();
      return;
    }
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    this.swipeAxis ??= lockAxis(dx, dy);
    if (this.swipeAxis === 'y') {
      // Down then left must not move the view: the drag stays a scroll or pull until it ends.
      this.swipeStart = null;
      return;
    }
    if (this.swipeAxis !== 'x') return;
    this.dragging.set(true);
    const hasNeighbour = this.neighbour(dx < 0 ? 1 : -1) !== undefined;
    this.dragX.set(hasNeighbour ? dx : dx / 4);
  }

  /** Switches between the phone tabs; a swipe right on a view behind More goes to Transactions. */
  protected onTouchEnd(event: TouchEvent): void {
    if (this.endPull()) {
      this.swipeStart = null;
      this.dragging.set(false);
      this.dragX.set(0);
      return;
    }
    const start = this.swipeStart;
    const touch = event.changedTouches[0];
    this.swipeStart = null;
    this.dragging.set(false);
    this.dragX.set(0);
    if (!start || !touch) return;
    const direction = swipeDirection(touch.clientX - start.x, touch.clientY - start.y);
    const target = direction ? this.neighbour(direction) : undefined;
    if (!target) return;
    void this.router.navigateByUrl(`/${target}`).then((ok) => {
      if (ok) {
        this.slideFrom.set(direction);
        tapHaptic();
      }
    });
  }

  protected onTouchCancel(): void {
    this.pullStart = null;
    if (this.pulling()) {
      this.pulling.set(false);
      this.resetPull();
    }
    this.swipeStart = null;
    this.dragging.set(false);
    this.dragX.set(0);
  }

  private neighbour(direction: -1 | 1): string | undefined {
    return swipeNeighbour(this.entry()?.path ?? '', direction);
  }

  /** A short tick on every tap of an enabled control; a no-op on devices that cannot vibrate. */
  protected onDocumentClick(event: Event): void {
    if (isHapticTarget(event.target)) tapHaptic();
  }

  protected toggleSound(): void {
    const sound = !this.soundOn();
    this.store.update((data) => ({ ...data, settings: { ...data.settings, sound } }));
  }

  protected toggleHaptics(): void {
    const haptics = !this.hapticsOn();
    this.store.update((data) => ({ ...data, settings: { ...data.settings, haptics } }));
  }

  protected toggleMore(): void {
    this.settingsOpen.set(false);
    this.moreOpen.update((open) => !open);
  }

  /** Pixels the More sheet is dragged down while a finger holds it. */
  protected readonly sheetDrag = signal(0);
  protected readonly sheetDragging = signal(false);
  private sheetStartY: number | null = null;
  private readonly sheetSpeed = new DragSpeed();

  protected onSheetTouchStart(event: TouchEvent): void {
    const sheet = event.currentTarget as HTMLElement;
    // Content that is scrolled down keeps the gesture for scrolling.
    const canDrag = event.touches.length === 1 && this.moreOpen() && sheet.scrollTop <= 0;
    this.sheetStartY = canDrag ? event.touches[0].clientY : null;
    if (canDrag) this.sheetSpeed.start(event.touches[0].clientY, event.timeStamp);
    this.sheetDrag.set(0);
  }

  protected onSheetTouchMove(event: TouchEvent): void {
    if (this.sheetStartY === null) return;
    const sheet = event.currentTarget as HTMLElement;
    const dy = event.touches[0].clientY - this.sheetStartY;
    // An upward move or a scrolled sheet is a scroll, not a drag.
    if (sheet.scrollTop > 0 || (dy < 0 && !this.sheetDragging())) {
      this.sheetStartY = null;
      this.sheetDragging.set(false);
      this.sheetDrag.set(0);
      return;
    }
    this.sheetSpeed.move(event.touches[0].clientY, event.timeStamp);
    this.sheetDragging.set(true);
    this.sheetDrag.set(sheetDragOffset(dy));
  }

  protected onSheetTouchEnd(event?: TouchEvent): void {
    const speed = this.sheetSpeed.at(event?.timeStamp ?? 0);
    const close = this.sheetDragging() && shouldCloseSheet(this.sheetDrag(), speed);
    this.sheetStartY = null;
    this.sheetDragging.set(false);
    this.sheetDrag.set(0);
    if (close) this.closeMore();
  }

  /** Pixels (negative = up) the closed More sheet is lifted while a finger drags it up from the tab bar. */
  protected readonly sheetLift = signal(0);
  protected readonly sheetLifting = signal(false);
  private tabBarStart: { x: number; y: number } | null = null;
  private readonly tabBarSpeed = new DragSpeed();

  protected onTabBarTouchStart(event: TouchEvent): void {
    const touch = event.touches[0];
    // The add button pokes out above the bar: a slightly upward tap on it must not open the sheet.
    const onAddButton = (event.target as Element | null)?.closest(
      '[data-testid="tab-add-expense"]',
    );
    const single = event.touches.length === 1 && !!touch && !this.moreOpen() && !onAddButton;
    this.tabBarStart = single ? { x: touch.clientX, y: touch.clientY } : null;
    if (single) this.tabBarSpeed.start(touch.clientY, event.timeStamp);
  }

  /** Once the finger clearly goes up, the sheet slides out with it (the bar has `touch-action: none`, so the page stays still). */
  protected onTabBarTouchMove(event: TouchEvent): void {
    const start = this.tabBarStart;
    const touch = event.touches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (!this.sheetLifting() && !startsSheetLift(dx, dy)) return;
    this.tabBarSpeed.move(touch.clientY, event.timeStamp);
    this.settingsOpen.set(false);
    this.sheetLifting.set(true);
    this.sheetLift.set(sheetLiftOffset(dy));
  }

  protected onTabBarTouchCancel(): void {
    this.resetLift();
  }

  /** Releasing opens the sheet when it was dragged far or flicked; otherwise it slides back. Taps fall through to the tabs. */
  protected onTabBarTouchEnd(event: TouchEvent): void {
    const lifted = this.sheetLifting();
    const open = lifted && shouldOpenSheet(this.sheetLift(), this.tabBarSpeed.at(event.timeStamp));
    this.resetLift();
    if (!lifted) return;
    // A drag is not a tap on the tab under the finger.
    event.preventDefault();
    if (open) this.moreOpen.set(true);
  }

  private resetLift(): void {
    this.tabBarStart = null;
    this.sheetLifting.set(false);
    this.sheetLift.set(0);
  }

  protected closeMore(): void {
    this.moreOpen.set(false);
    this.settingsOpen.set(false);
  }

  protected selectLanguage(event: Event): void {
    this.i18n.setLanguage((event.target as HTMLSelectElement).value as Language);
  }

  protected readonly cheering = computed(() => this.cheer() !== null);
  protected readonly equipped = computed(() => this.store.game().equipped);

  /** The launcher shortcut that was tapped; it waits here while the app is locked. */
  private readonly quickAddPending = signal<ShortcutTarget | null>(null);

  protected readonly back = inject(BackNavigation);

  constructor() {
    this.back.registerSheet(
      () => this.moreOpen(),
      () => this.closeMore(),
    );
    inject(QUICK_ADD)?.onRequested((target) => this.quickAddPending.set(target));
    effect(() => {
      const target = this.quickAddPending();
      if (!target || this.lock.blocked()) return;
      this.quickAddPending.set(null);
      if (target === 'budgets') void this.router.navigateByUrl('/budgets');
      else this.headerEvents.requestAddExpense();
    });
    effect(() => {
      this.url();
      this.moreOpen.set(false);
    });
    effect(() => {
      const earned = this.store.game().goldEarned;
      const gained = this.goldPrev === null ? 0 : earned - this.goldPrev;
      this.goldPrev = earned;
      if (gained <= 0) return;
      clearTimeout(this.goldGainTimer);
      this.goldGain.set(gained);
      this.goldGainTimer = setTimeout(() => this.goldGain.set(null), GOLD_GAIN_MS);
    });
    effect(() => {
      const event = this.gameEvents.latest();
      if (!event) return;
      clearTimeout(this.cheerTimer);
      this.cheer.set(cheerMessage(event, (key, params) => this.i18n.t(key, params)));
      this.cheerTimer = setTimeout(() => this.cheer.set(null), this.cheerMs);
      if (event.kind === 'expense-added') {
        clearTimeout(this.hopTimer);
        this.hopping.set(true);
        this.hopTimer = setTimeout(() => this.hopping.set(false), MOMENT_MS);
      }
    });
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.cheerTimer);
      clearTimeout(this.hopTimer);
      clearTimeout(this.goldGainTimer);
      clearTimeout(this.viewEnterTimer);
    });
  }
}
