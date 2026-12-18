import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
  computed,
  input,
} from '@angular/core';
import { BOSS_NAME, BossId, bossDef } from '../game/bosses';
import { SEASON_ACCENT, seasonOf } from '../game/seasons';
import { BossFace, SeasonDecor } from './boss-art-parts';

/**
 * The portrait of a boss as an SVG (viewBox 120 x 120) with the decor of the season of `month`.
 * An unknown or custom boss name is drawn as the Waste Oni. The SVG fills its parent, so it works
 * at 120 px as well as at 40 px.
 */
@Component({
  selector: 'app-boss-art',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  imports: [BossFace, SeasonDecor],
  styleUrl: './boss-art.css',
  templateUrl: './boss-art.html',
  host: {
    '[attr.data-boss]': 'art()',
    '[attr.data-season]': 'season()',
    '[attr.data-wounded]': 'wounded() ? "true" : null',
    '[style.--season-accent]': 'accent()',
  },
})
export class BossArt {
  /** The stored boss name. */
  readonly boss = input.required<string>();
  /** The month key, for example `2026-12`, that decides the season. */
  readonly month = input.required<string>();
  /** Shows cracks and faded colors; only for the large portrait of the boss in the fight. */
  readonly wounded = input(false);

  protected readonly art = computed<BossId>(() => bossDef(this.boss())?.id ?? BOSS_NAME);
  protected readonly season = computed(() => seasonOf(this.month()));
  protected readonly accent = computed(() => SEASON_ACCENT[this.season()]);
}
