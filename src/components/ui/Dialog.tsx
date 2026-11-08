import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { MedifyLogo } from '@/components/shell/MedifyLogo';
import { elevation, palette, radii, spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

import { AppText } from './AppText';

type DialogProps = {
  isVisible: boolean;
  /** Called on Escape / Android back / tapping the scrim. */
  onClose: () => void;
  title: string;
  children?: ReactNode;
  /** Buttons, laid out in a row. */
  actions: ReactNode;
};

const MAX_WIDTH = 360;

/** Centred modal card with the Medify logo, as in 148/149. */
export function Dialog({ isVisible, onClose, title, children, actions }: DialogProps) {
  const motion = useMotion();
  return (
    <Modal transparent animationType="none" visible={isVisible} onRequestClose={onClose}>
      <View style={styles.root}>
        <Animated.View entering={motion.fadeIn} style={[StyleSheet.absoluteFill, styles.scrim]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
          />
        </Animated.View>
        <Animated.View
          entering={motion.dialogIn}
          style={styles.card}
          accessibilityViewIsModal
          role="dialog"
          aria-modal
          aria-label={title}>
          <MedifyLogo size={56} hasWordmark={false} />
          <AppText variant="heading" style={styles.center} accessibilityRole="header">
            {title}
          </AppText>
          {children}
          <View style={styles.actions}>{actions}</View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  scrim: { backgroundColor: c.scrim },
  card: {
    width: '100%',
    maxWidth: MAX_WIDTH,
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.xl,
    borderRadius: radii.lg,
    backgroundColor: c.surface,
    boxShadow: elevation.raised,
  },
  center: { textAlign: 'center' },
  actions: {
    flexDirection: 'row',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: spacing.md,
    marginTop: spacing.sm,
    alignSelf: 'stretch',
  },
});
