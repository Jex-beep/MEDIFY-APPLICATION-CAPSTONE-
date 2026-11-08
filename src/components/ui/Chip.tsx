import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { palette, radii, spacing, type ColorName } from '@/theme';

import { AppText } from './AppText';

export type ChipTone = 'toTake' | 'taken' | 'alert' | 'late' | 'info' | 'neutral';

type ChipProps = {
  label: string;
  tone?: ChipTone;
  /** Draws a border in the tone's strong colour (e.g. "Confirmed late"). */
  isOutlined?: boolean;
  icon?: ReactNode;
};

const TEXT_TONE: Readonly<Record<ChipTone, ColorName>> = {
  toTake: 'toTakeStrong',
  taken: 'takenStrong',
  alert: 'alertStrong',
  late: 'lateStrong',
  info: 'infoStrong',
  neutral: 'textMuted',
};

/** Small status pill. Meaning is always in the text, never only in the colour. */
export function Chip({ label, tone = 'neutral', isOutlined = false, icon }: ChipProps) {
  return (
    <View style={[styles.chip, toneStyles[tone], isOutlined && outlineStyles[tone]]}>
      {icon}
      <AppText variant="label" tone={TEXT_TONE[tone]}>
        {label}
      </AppText>
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: 'transparent',
  },
});

const toneStyles = StyleSheet.create({
  toTake: { backgroundColor: c.toTakeSoft },
  taken: { backgroundColor: c.takenSoft },
  alert: { backgroundColor: c.alertSoft },
  late: { backgroundColor: c.lateSoft },
  info: { backgroundColor: c.infoSoft },
  neutral: { backgroundColor: c.surfaceMuted },
});

const outlineStyles = StyleSheet.create({
  toTake: { borderColor: c.toTakeStrong },
  taken: { borderColor: c.takenBorder },
  alert: { borderColor: c.alertBorder },
  late: { borderColor: c.lateBorder },
  info: { borderColor: c.infoStrong },
  neutral: { borderColor: c.border },
});
