export type ColorName =
  | 'background'
  | 'headerBg'
  | 'surface'
  | 'surfaceMuted'
  | 'border'
  | 'controlBorder'
  | 'text'
  | 'textMuted'
  | 'primary'
  | 'primaryPressed'
  | 'onPrimary'
  | 'brandDark'
  | 'accent'
  | 'toTakeSoft'
  | 'toTakeStrong'
  | 'takenSoft'
  | 'takenBorder'
  | 'takenStrong'
  | 'alertSoft'
  | 'alertBorder'
  | 'alertStrong'
  | 'lateSoft'
  | 'lateBorder'
  | 'lateStrong'
  | 'infoSoft'
  | 'infoStrong'
  | 'skippedStrong'
  | 'focusRing'
  | 'scrim';

export type Palette = Readonly<Record<ColorName, string>>;

const light: Palette = {
  background: '#F4F2ED',
  headerBg: '#FAF8F3',
  surface: '#FFFFFF',
  surfaceMuted: '#EFEDE7',
  // Decoration only (cards, dividers). The edge of a field uses controlBorder.
  border: '#E2DFD6',
  // The edge of a text field: at least 3:1 on surface and background (WCAG 1.4.11).
  controlBorder: '#7D8480',
  text: '#1C2421',
  textMuted: '#55605B',
  primary: '#1E5B4A',
  primaryPressed: '#174A3C',
  onPrimary: '#FFFFFF',
  brandDark: '#163F35',
  // Decoration only: never use as a text colour.
  accent: '#E8735A',
  toTakeSoft: '#F8D3C6',
  toTakeStrong: '#A33A22',
  takenSoft: '#D7ECE3',
  takenBorder: '#5E9F86',
  takenStrong: '#1D6149',
  alertSoft: '#FBE1E1',
  alertBorder: '#D9575B',
  alertStrong: '#A61B1F',
  lateSoft: '#FDF2D8',
  lateBorder: '#E2B54E',
  lateStrong: '#7A4F00',
  infoSoft: '#DDE9F8',
  infoStrong: '#1D4F91',
  skippedStrong: '#5B605D',
  focusRing: '#1D4F91',
  scrim: 'rgba(28,36,33,0.45)',
};

// Rough dark set; the dark theme is deferred and not wired up yet.
const dark: Palette = {
  background: '#121715',
  headerBg: '#171D1A',
  surface: '#1D2421',
  surfaceMuted: '#252D29',
  border: '#34403A',
  controlBorder: '#7E8A84',
  text: '#ECEFEC',
  textMuted: '#AAB4AF',
  primary: '#7FC3A9',
  primaryPressed: '#6AB096',
  onPrimary: '#0F2A22',
  brandDark: '#163F35',
  accent: '#E8735A',
  toTakeSoft: '#4A2A21',
  toTakeStrong: '#F6B7A4',
  takenSoft: '#1F3A30',
  takenBorder: '#5E9F86',
  takenStrong: '#A8DCC6',
  alertSoft: '#4A2224',
  alertBorder: '#D9575B',
  alertStrong: '#F7B4B5',
  lateSoft: '#40331A',
  lateBorder: '#E2B54E',
  lateStrong: '#F2D58D',
  infoSoft: '#1E2F47',
  infoStrong: '#AFCBF2',
  skippedStrong: '#B5BBB8',
  focusRing: '#AFCBF2',
  scrim: 'rgba(0,0,0,0.6)',
};

export const palette = { light, dark } as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

export const radii = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

export const fontFamilies = {
  regular: 'PlusJakartaSans_400Regular',
  semiBold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
} as const;

export type TypographyVariant =
  | 'display'
  | 'title'
  | 'heading'
  | 'body'
  | 'bodyStrong'
  | 'label'
  | 'counter'
  | 'tabLabel';

type TypeStyle = Readonly<{ fontSize: number; lineHeight: number; fontFamily: string }>;

// Weight is expressed through the font family (400 / 600 / 700 faces).
export const typography: Readonly<Record<TypographyVariant, TypeStyle>> = {
  display: { fontSize: 28, lineHeight: 34, fontFamily: fontFamilies.bold },
  title: { fontSize: 22, lineHeight: 28, fontFamily: fontFamilies.bold },
  heading: { fontSize: 18, lineHeight: 24, fontFamily: fontFamilies.bold },
  body: { fontSize: 16, lineHeight: 24, fontFamily: fontFamilies.regular },
  bodyStrong: { fontSize: 16, lineHeight: 24, fontFamily: fontFamilies.semiBold },
  label: { fontSize: 16, lineHeight: 20, fontFamily: fontFamilies.semiBold },
  counter: { fontSize: 28, lineHeight: 32, fontFamily: fontFamilies.bold },
  // The only text under 16 (D7): always paired with an icon and an active indicator.
  tabLabel: { fontSize: 14, lineHeight: 18, fontFamily: fontFamilies.semiBold },
};

export const touch = { min: 48 } as const;

export const layout = { wideBreakpoint: 900, maxContent: 1120, singleColumn: 760 } as const;

export const elevation = {
  card: '0px 1px 2px rgba(28, 36, 33, 0.06), 0px 2px 8px rgba(28, 36, 33, 0.06)',
  raised: '0px 4px 16px rgba(28, 36, 33, 0.14)',
} as const;

/** Durations in ms. The easing curve lives in `motion.ts` (it needs Reanimated). */
export const motionTokens = { fast: 150, base: 220, slow: 300 } as const;
