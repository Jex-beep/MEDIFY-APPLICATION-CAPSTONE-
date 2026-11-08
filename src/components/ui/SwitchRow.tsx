import { StyleSheet, View } from 'react-native';

import { palette, radii, spacing, touch } from '@/theme';

import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

type SwitchRowProps = {
  label: string;
  description?: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
};

const TRACK_W = 48;
const TRACK_H = 28;
const THUMB = 22;
const INSET = 3;

/** A whole-row on/off switch (177). The state is also visible as the thumb position. */
export function SwitchRow({ label, description, isOn, onChange }: SwitchRowProps) {
  return (
    <PressableScale
      accessibilityRole="switch"
      accessibilityState={{ checked: isOn }}
      accessibilityLabel={description ? `${label}. ${description}` : label}
      onPress={() => onChange(!isOn)}
      style={styles.row}
      pressedStyle={styles.pressed}>
      <View style={[styles.track, isOn && styles.trackOn]}>
        <View style={[styles.thumb, isOn && styles.thumbOn]} />
      </View>
      <View style={styles.text}>
        <AppText variant="bodyStrong">{label}</AppText>
        {description && <AppText tone="textMuted">{description}</AppText>}
      </View>
    </PressableScale>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    minHeight: touch.min,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.sm,
  },
  pressed: { backgroundColor: c.surfaceMuted },
  track: {
    width: TRACK_W,
    height: TRACK_H,
    borderRadius: TRACK_H / 2,
    backgroundColor: c.surfaceMuted,
    borderWidth: 1,
    borderColor: c.textMuted,
    justifyContent: 'center',
  },
  trackOn: { backgroundColor: c.primary, borderColor: c.primary },
  thumb: {
    width: THUMB,
    height: THUMB,
    marginLeft: INSET - 1,
    borderRadius: THUMB / 2,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  thumbOn: { marginLeft: TRACK_W - THUMB - INSET - 1 },
  text: { flex: 1, gap: 2 },
});
