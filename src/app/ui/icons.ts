/** Path for a circle, so every icon is a list of `d` strings drawn with one stroke style. */
function circle(cx: number, cy: number, r: number): string {
  return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
}

/** Stroke icons on a 24 x 24 grid, drawn with `currentColor`. */
export const ICONS = {
  home: ['M3 11l9-8 9 8', 'M5 10v10h14V10', 'M10 20v-6h4v6'],
  cart: [
    circle(9, 20, 1),
    circle(18, 20, 1),
    'M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h8.2a2 2 0 0 0 2-1.5L22 7H6',
  ],
  utensils: ['M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10', 'M17 21V3c-2.5 1.5-3.5 4.5-3.5 8H17'],
  train: [
    'M8 3h8a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z',
    'M5 11h14M9 14h.01M15 14h.01M8 21l2-3M16 21l-2-3',
  ],
  tv: ['M4 5h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z', 'M8 22l4-4 4 4'],
  gamepad: ['M7 6h10a5 5 0 0 1 0 12H7A5 5 0 0 1 7 6z', 'M8 10v4M6 12h4M15 13h.01M18 11h.01'],
  heart: ['M12 21s-8-5.5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.5-8 11-8 11z'],
  more: ['M5 12h.01M12 12h.01M19 12h.01'],
  shirt: ['M8 3L3 6l2 4 3-1v12h8V9l3 1 2-4-5-3a4 4 0 0 1-8 0z'],
  plane: [
    'M17.8 19.2L16 11l3.5-3.5a2.1 2.1 0 0 0-3-3L13 8 4.8 6.2 3.4 7.6l6.3 3.4-3.5 3.6L3 14l-1 1 4 2 2 4 1-1-.5-3.1 3.6-3.5 3.4 6.3z',
  ],
  book: ['M4 19V5a2 2 0 0 1 2-2h14v14H6a2 2 0 0 0-2 2z', 'M4 19a2 2 0 0 0 2 2h14v-4'],
  paw: [
    circle(5, 11, 1.8),
    circle(9, 6, 1.8),
    circle(15, 6, 1.8),
    circle(19, 11, 1.8),
    'M12 11c-3 0-6 4-6 7a2.5 2.5 0 0 0 3 2.4c1-.3 2-.5 3-.5s2 .2 3 .5A2.5 2.5 0 0 0 18 18c0-3-3-7-6-7z',
  ],
  flower: [
    circle(12, 12, 2.5),
    circle(12, 6, 3),
    circle(12, 18, 3),
    circle(6, 12, 3),
    circle(18, 12, 3),
  ],
  gift: [
    'M20 12v9H4v-9M2 7h20v5H2z',
    'M12 21V7M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z',
  ],
  coin: [
    circle(12, 12, 9),
    'M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.6 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1 0-2-.5-2.5-1.5M12 6v2m0 8v2',
  ],
  car: ['M5 17H3v-5l2-5h14l2 5v5h-2', 'M3 12h18', circle(7, 17, 2), circle(17, 17, 2), 'M9 17h6'],
  coffee: [
    'M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z',
    'M17 10h2a2 2 0 0 1 0 4h-2',
    'M8 2v3M12 2v3',
  ],
  music: ['M9 18V5l11-2v13', circle(6, 18, 3), circle(17, 16, 3)],
  bolt: ['M13 2L4 14h7l-1 8 9-12h-7z'],
  phone: ['M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z', 'M11 18h2'],
  briefcase: ['M3 7h18v13H3z', 'M9 7V4h6v3', 'M3 13h18'],
  tag: ['M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z', 'M7.5 7.5h.01'],
  pie: [circle(12, 12, 9), 'M12 3v9h9'],
  list: ['M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01'],
  repeat: ['M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3'],
  transfer: ['M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7'],
  cloud: ['M7 18a4 4 0 0 1-.6-7.96A6 6 0 0 1 18 9.5a4.25 4.25 0 0 1-.5 8.5H7z'],
  download: ['M12 3v12M7 10l5 5 5-5M4 21h16'],
  target: [circle(12, 12, 9), circle(12, 12, 5), circle(12, 12, 1)],
  star: ['M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2-6.2 3.2 1.2-6.8-5-4.9 6.9-1z'],
  bank: ['M3 10l9-6 9 6zM5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18'],
  calendar: [
    'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
    'M3 10h18M8 3v4M16 3v4',
  ],
  skull: [
    'M12 3a8 8 0 0 0-8 8c0 2.5 1.2 4.4 3 5.6V21h10v-4.4c1.8-1.2 3-3.1 3-5.6a8 8 0 0 0-8-8z',
    circle(9, 11, 1.5),
    circle(15, 11, 1.5),
    'M10 21v-3M14 21v-3',
  ],
  piggy: [
    'M19 11c0-3.3-3.1-6-7-6S5 7.7 5 11c0 2 1 3.7 2.5 4.8V19h3v-1.5h3V19h3v-3.2c1-.8 1.7-1.7 2-2.8h1.5v-3z',
    'M15 10h.01M3 8l2 2',
  ],
  help: [circle(12, 12, 9), 'M9.5 9.5a2.5 2.5 0 0 1 5 .2c0 1.7-2.5 2-2.5 3.8M12 17h.01'],
  settings: ['M4 7h10M18 7h2M4 17h2M10 17h10', circle(16, 7, 2), circle(8, 17, 2)],
  trash: ['M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15M10 11v6M14 11v6'],
  monitor: ['M3 4h18v12H3zM8 20h8M12 16v4'],
  sun: [
    circle(12, 12, 4),
    'M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  ],
  moon: ['M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z'],
  flame: [
    'M12 22c4 0 7-2.8 7-7 0-3-1.8-5-3.5-7-.5 1.5-1.5 2.5-2.5 3 0-3-1.5-5.5-4-7 .3 3-1 4.5-2.3 6.2C5.5 11.7 5 13 5 15c0 4.2 3 7 7 7z',
  ],
  flag: ['M5 21V4M5 4h13l-2.5 4 2.5 4H5'],
  shield: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z'],
  trophy: [
    'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8 21h8M10 18h4',
  ],
  lock: ['M6 11h12v10H6zM8 11V8a4 4 0 0 1 8 0v3'],
  rules: ['M4 6h16M7 12h10M10 18h4'],
} as const satisfies Record<string, readonly string[]>;

export type IconName = keyof typeof ICONS;

/** Kanji that older versions stored as a category icon, mapped to the icon that replaces them. */
const LEGACY_ICONS: Readonly<Record<string, IconName>> = {
  家: 'home',
  菜: 'cart',
  食: 'utensils',
  駅: 'train',
  録: 'tv',
  遊: 'gamepad',
  薬: 'heart',
  他: 'more',
  服: 'shirt',
  旅: 'plane',
  本: 'book',
  猫: 'paw',
  花: 'flower',
  銭: 'coin',
  給: 'gift',
};

/** The icon for a stored name: a current name, a legacy kanji, or the generic tag. */
export function resolveIcon(name: string): IconName {
  if (Object.hasOwn(ICONS, name)) return name as IconName;
  return (Object.hasOwn(LEGACY_ICONS, name) ? LEGACY_ICONS[name] : undefined) ?? 'tag';
}
