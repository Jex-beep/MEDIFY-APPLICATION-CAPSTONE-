import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { headingProps } from '@/components/ui/heading';
import { spacing, type ColorName } from '@/theme';

type SectionHeaderProps = {
  eyebrow?: string;
  title: string;
  lead?: string;
  tone?: ColorName;
  isCentred?: boolean;
};

/** A landing section's level-2 heading, with an optional small label above and lead below. */
export function SectionHeader({ eyebrow, title, lead, tone = 'brandDark', isCentred = false }: SectionHeaderProps) {
  const align = isCentred ? styles.centre : null;
  return (
    <View style={styles.wrap}>
      {eyebrow && (
        <AppText variant="label" tone={tone === 'brandDark' ? 'takenStrong' : tone} style={align}>
          {eyebrow}
        </AppText>
      )}
      <AppText variant="title" tone={tone} style={align} {...headingProps(2)}>
        {title}
      </AppText>
      {lead && (
        <AppText tone={tone === 'brandDark' ? 'textMuted' : tone} style={align}>
          {lead}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  centre: { textAlign: 'center' },
});
