/**
 * Everything a child can paint with in the Coloring Book.
 */

/** Saved as a stroke's color in place of a hex value. */
export const RAINBOW = 'rainbow';

export const RAINBOW_STOPS = [
  '#E74C3C',
  '#F39C12',
  '#F1C40F',
  '#2ECC71',
  '#3498DB',
  '#9B59B6',
];

/**
 * Listed in pairs: the palette shows each pair as one column, a lighter and a
 * darker shade of the same family, so neighbours are easy to compare.
 */
export const COLORS = [
  { color: RAINBOW, nameKey: 'colorRainbow' },
  { color: '#FFFFFF', nameKey: 'colorWhite' },
  { color: '#E74C3C', nameKey: 'colorRed' },
  { color: '#A5231B', nameKey: 'colorDarkRed' },
  { color: '#FF6FA5', nameKey: 'colorPink' },
  { color: '#D6247A', nameKey: 'colorMagenta' },
  { color: '#F39C12', nameKey: 'colorOrange' },
  { color: '#FF7F66', nameKey: 'colorCoral' },
  { color: '#F1C40F', nameKey: 'colorYellow' },
  { color: '#C99700', nameKey: 'colorGold' },
  { color: '#A8E04A', nameKey: 'colorLime' },
  { color: '#2ECC71', nameKey: 'colorGreen' },
  { color: '#1E7B3C', nameKey: 'colorDarkGreen' },
  { color: '#159F94', nameKey: 'colorTeal' },
  { color: '#7FDBFF', nameKey: 'colorSkyBlue' },
  { color: '#3498DB', nameKey: 'colorBlue' },
  { color: '#1F3A93', nameKey: 'colorNavy' },
  { color: '#C3A6FF', nameKey: 'colorLavender' },
  { color: '#9B59B6', nameKey: 'colorPurple' },
  { color: '#FFD3AC', nameKey: 'colorPeach' },
  { color: '#C99A6B', nameKey: 'colorTan' },
  { color: '#8B5E3C', nameKey: 'colorBrown' },
  { color: '#9AA5AD', nameKey: 'colorGray' },
  { color: '#2C2C2C', nameKey: 'colorBlack' },
];

/** Stamp shapes, drawn in a 100 x 100 box centred on (50, 50). */
export const STAMPS = [
  {
    key: 'star',
    nameKey: 'stampStar',
    icon: 'star',
    path: 'M50 3 L62 36 L97 37 L69 59 L79 93 L50 73 L21 93 L31 59 L3 37 L38 36 Z',
  },
  {
    key: 'heart',
    nameKey: 'stampHeart',
    icon: 'heart',
    path: 'M50 90 C20 68 4 52 4 32 C4 18 15 8 28 8 C38 8 46 14 50 23 C54 14 62 8 72 8 C85 8 96 18 96 32 C96 52 80 68 50 90 Z',
  },
  {
    key: 'flower',
    nameKey: 'stampFlower',
    icon: 'flower',
    path: 'M50 34 C38 -2 84 8 66 38 C100 22 108 68 70 62 C94 90 52 114 50 70 C48 114 6 90 30 62 C-8 68 0 22 34 38 C16 8 62 -2 50 34 Z',
  },
];

export const STAMP_KEYS = STAMPS.map(s => s.key);

/** A stamp is this many times as wide as the brush that placed it. */
export const STAMP_SCALE = 3.5;

export const BRUSH_SIZES = [
  { width: 8, key: 'brushSizeSmall' },
  { width: 14, key: 'brushSizeMedium' },
  { width: 26, key: 'brushSizeLarge' },
];
