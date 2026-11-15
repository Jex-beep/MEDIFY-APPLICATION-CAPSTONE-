import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { palette, radii, spacing, type ColorName } from '@/theme';

import { AppText } from './AppText';

export type NoticeTone = 'late' | 'info' | 'taken' | 'alert' | 'neutral';

type NoticeBoxProps = {
  tone?: NoticeTone;
  title?: string;
  children?: ReactNode;
};

const TEXT_TONE: Readonly<Record<NoticeTone, ColorName>> = {
  late: 'lateStrong',
  info: 'infoStrong',
  taken: 'takenStrong',
  alert: 'alertStrong',
  neutral: 'text',
};

/** A tinted box for safety notes and explanations (153, 177). Text carries the meaning. */
export function NoticeBox({ tone = 'info', title, children }: NoticeBoxProps) {
  const textTone = TEXT_TONE[tone];
  return (
    <View style={[styles.box, toneStyles[tone]]}>
      {title && (
        <AppText variant="bodyStrong" tone={textTone}>
          {title}
        </AppText>
      )}
      {typeof children === 'string' ? <AppText tone={textTone}>{children}</AppText> : children}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  box: { gap: spacing.xs, padding: spacing.lg, borderRadius: radii.md, borderWidth: 1 },
});

const toneStyles = StyleSheet.create({
  late: { backgroundColor: c.lateSoft, borderColor: c.lateBorder },
  info: { backgroundColor: c.infoSoft, borderColor: c.infoStrong },
  taken: { backgroundColor: c.takenSoft, borderColor: c.takenBorder },
  alert: { backgroundColor: c.alertSoft, borderColor: c.alertBorder },
  neutral: { backgroundColor: c.surfaceMuted, borderColor: c.border },
});
