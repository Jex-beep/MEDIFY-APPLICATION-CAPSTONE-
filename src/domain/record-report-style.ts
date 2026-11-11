import type { OutcomeCounts } from '@/data/record-types';
import { palette } from '@/theme/tokens';

/** Colours and the logo shared by the printable HTML report and the downloaded PDF. */
export const REPORT_COLOURS = {
  text: palette.light.text,
  muted: palette.light.textMuted,
  border: palette.light.border,
  surfaceMuted: palette.light.surfaceMuted,
  brand: palette.light.brandDark,
  accent: palette.light.accent,
  white: palette.light.surface,
  takenSoft: palette.light.takenSoft,
  takenStrong: palette.light.takenStrong,
  lateBorder: palette.light.lateBorder,
  lateSoft: palette.light.lateSoft,
  lateStrong: palette.light.lateStrong,
  skipped: palette.light.skippedStrong,
  alert: palette.light.alertBorder,
  alertStrong: palette.light.alertStrong,
} as const;

export type ReportColour = keyof typeof REPORT_COLOURS;

export const SEGMENT_COLOURS: Readonly<Record<keyof OutcomeCounts, string>> = {
  onTime: REPORT_COLOURS.takenStrong,
  late: REPORT_COLOURS.lateBorder,
  skipped: REPORT_COLOURS.skipped,
  notConfirmed: REPORT_COLOURS.alert,
};

/** The Medify mark on a 36 x 36 grid: a rounded square, a dot and a two-tone capsule. */
export const LOGO = {
  viewBox: 36,
  frame: 'M10 0H26A10 10 0 0 1 36 10V26A10 10 0 0 1 26 36H10A10 10 0 0 1 0 26V10A10 10 0 0 1 10 0Z',
  dot: { cx: 18, cy: 9, r: 3 },
  capsuleTop: 'M13 19a5 5 0 0 1 10 0v4H13z',
  capsuleBottom: 'M13 23h10v4a5 5 0 0 1-10 0z',
} as const;

export interface Rgb01 {
  r: number;
  g: number;
  b: number;
}

/** "#1D6149" to channels from 0 to 1. Theme report colours are always 6-digit hex. */
export function hexToRgb01(hex: string): Rgb01 {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new Error(`Expected a colour as #rrggbb, got "${hex}"`);
  const channel = (h: string) => parseInt(h, 16) / 255;
  return { r: channel(match[1]), g: channel(match[2]), b: channel(match[3]) };
}
