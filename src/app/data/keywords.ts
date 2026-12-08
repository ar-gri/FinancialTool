import { de } from '../i18n/de';
import { en } from '../i18n/en';
import { Category } from './model';

/** Keywords per category id; ids that match no category are keywords without a category. */
export type CategoryKeywords = Readonly<Record<string, readonly string[]>>;

/**
 * Built-in German merchants and services per seeded category id (see `seed.ts`). `other` has
 * none: it is the fallback for payees that match nothing.
 */
const DEFAULT_KEYWORDS: Readonly<Record<string, readonly string[]>> = {
  rent: [
    'miete',
    'kaltmiete',
    'warmmiete',
    'vermieter',
    'hausverwaltung',
    'wohnungsbau',
    'vonovia',
    'leg',
    'gewobag',
    'degewo',
    'howoge',
    'nebenkosten',
  ],
  groceries: [
    'rewe',
    'lidl',
    'aldi',
    'edeka',
    'e-center',
    'kaufland',
    'netto',
    'penny',
    'norma',
    'nahkauf',
    'tegut',
    'denns',
    'alnatura',
    'biocompany',
    'globus',
    'real',
    'marktkauf',
    'hit',
    'budni',
    'dm',
    'rossmann',
    'müller',
    'flink',
    'picnic',
    'getir',
    'gorillas',
  ],
  dining: [
    'lieferando',
    'takeaway',
    'takeaway.com',
    'just eat',
    'justeat',
    'wolt',
    'uber eats',
    'mcdonalds',
    'burger king',
    'kfc',
    'subway',
    'starbucks',
    'vapiano',
    'dean david',
    "l'osteria",
    'nordsee',
    'back-factory',
    'bäckerei',
    'kamps',
    'ditsch',
    'restaurant',
    'café',
    'pizzeria',
    'imbiss',
    'döner',
    'kebab',
    'mensa',
    'studentenwerk',
    'joeandthejuice',
    "domino's",
  ],
  transport: [
    'deutsche bahn',
    'db vertrieb',
    'bahn',
    'flixbus',
    'flixtrain',
    'bvg',
    'mvg',
    'hvv',
    'rmv',
    'vrr',
    'kvb',
    'vgn',
    'öpnv',
    'deutschlandticket',
    'shell',
    'aral',
    'esso',
    'total',
    'jet',
    'agip',
    'tankstelle',
    'tesla',
    'mobility+',
    'sixt',
    'europcar',
    'free now',
    'uber',
    'bolt',
    'tier',
    'lime',
    'nextbike',
    'lufthansa',
    'ryanair',
    'eurowings',
    'easyjet',
    'adac',
    'parkhaus',
    'parkster',
    'easypark',
  ],
  subscriptions: [
    'netflix',
    'spotify',
    'disney plus',
    'amazon prime',
    'prime video',
    'apple',
    'google',
    'google play',
    'proton',
    'youtube',
    'dazn',
    'sky',
    'wow',
    'rtl plus',
    'paramount',
    'audible',
    'deezer',
    'icloud',
    'dropbox',
    'microsoft',
    'adobe',
    'openai',
    'anthropic',
    'github',
    'telekom',
    'vodafone',
    'o2',
    '1&1',
    'congstar',
    'aldi talk',
    'freenet',
    'mobilcom',
    'netzclub',
    'vattenfall',
    'eon',
    'e.on',
    'enbw',
    'stadtwerke',
    'gez',
    'rundfunkbeitrag',
    'allianz',
    'huk',
    'huk-coburg',
    'ergo',
    'axa',
    'check24',
  ],
  leisure: [
    'vinted',
    'kino',
    'cinemaxx',
    'cinestar',
    'uci',
    'ticketmaster',
    'eventim',
    'reservix',
    'steam',
    'playstation',
    'nintendo',
    'xbox',
    'epic games',
    'mcfit',
    'fitx',
    'john reid',
    'clever fit',
    'urban sports',
    'decathlon',
    'saturn',
    'mediamarkt',
    'thalia',
    'hugendubel',
    'tonies',
    'zoo',
    'freizeitpark',
    'europa-park',
    'therme',
    'schwimmbad',
    'museum',
    'theater',
    'amazon',
    'ebay',
    'zalando',
    'otto',
    'h&m',
    'ikea',
    'obi',
    'hornbach',
    'bauhaus',
  ],
  health: [
    'apotheke',
    'dm apotheke',
    'shop apotheke',
    'docmorris',
    'mycare',
    'arzt',
    'zahnarzt',
    'praxis',
    'klinikum',
    'krankenhaus',
    'physiotherapie',
    'optiker',
    'fielmann',
    'apollo',
    'tk',
    'techniker krankenkasse',
    'aok',
    'barmer',
    'dak',
    'ikk',
    'hebamme',
    'labor',
    'sanitätshaus',
  ],
};

/** Lower-case category name (English or German seed name) to seeded category id. */
const SEED_IDS: ReadonlyMap<string, string> = new Map(
  Object.keys(DEFAULT_KEYWORDS).flatMap((id) => {
    const key = `category.default.${id}` as keyof typeof en;
    return [
      [en[key].toLowerCase(), id],
      [de[key].toLowerCase(), id],
    ] as const;
  }),
);

/** Lower-cases a keyword and collapses whitespace so that keywords compare equal. */
export function normalizeKeyword(word: string): string {
  return word.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * The built-in keywords for the categories the user has. A category gets the defaults of the
 * seeded category it is named after, in English or German; the user's own ids are UUIDs, so the
 * name is the only link. Categories without a seeded name get none.
 */
export function defaultKeywords(categories: readonly Category[]): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  const claimed = new Set<string>();
  for (const c of categories) {
    const seedId = SEED_IDS.get(c.name.trim().toLowerCase()) ?? c.id;
    const words = DEFAULT_KEYWORDS[seedId];
    // A second category with the same name gets none: a keyword belongs to one category.
    if (words && !claimed.has(seedId)) {
      claimed.add(seedId);
      result[c.id] = [...words];
    }
  }
  return result;
}

/**
 * Bank statements put numbered field markers in front of each line (`01aldi nord, damme de
 * 02karte nr. …`), which glue to the next word. Cuts them off so `aldi` is a whole word.
 */
export function withoutFieldMarkers(text: string): string {
  return text.replace(/(^|[^\d])0[1-9](?=\p{L})/gu, '$1 ');
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds a function that finds the category of a booking by keyword in its payee or purpose. A keyword matches only as
 * whole words (no letter or digit on either side). Of several matching keywords the longest wins,
 * so `dm apotheke` beats `dm`. Keywords of categories that no longer exist are skipped.
 * Returns `null` when nothing matches.
 */
export function keywordMatcher(
  keywords: CategoryKeywords,
  categories: readonly Category[],
): (payee: string, purpose?: string) => string | null {
  const known = new Set(categories.map((c) => c.id));
  const entries = Object.entries(keywords)
    .filter(([categoryId]) => known.has(categoryId))
    .flatMap(([categoryId, words]) =>
      words
        .map((raw) => normalizeKeyword(raw))
        .filter(Boolean)
        .map((word) => ({ word, categoryId })),
    )
    .sort((a, b) => b.word.length - a.word.length)
    .map(({ word, categoryId }) => ({
      categoryId,
      pattern: new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(word)}(?![\\p{L}\\p{N}])`, 'u'),
    }));
  return (payee, purpose) => {
    const texts = [payee, purpose ?? ''].map((t) => withoutFieldMarkers(normalizeKeyword(t)));
    return entries.find((e) => texts.some((t) => e.pattern.test(t)))?.categoryId ?? null;
  };
}
