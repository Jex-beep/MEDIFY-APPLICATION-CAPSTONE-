import { SymbolView } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { OFFLINE_COPY, savedAtLine, waitingLine } from '@/domain/offline-copy';
import { palette, radii, spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

import { useOfflineStatus } from './use-offline-status';

const ICON_SIZE = 20;

/**
 * Under the Today header (it-11 Step 8): says when the list shown is the copy saved on this
 * phone, and how many confirmations wait to be sent. A status, never an alert. Nothing on the
 * web or in mock mode (`isSupported` false, D10).
 */
export function OfflineBanner() {
  const motion = useMotion();
  const { isSupported, isOffline, savedAt, pendingCount, syncNow } = useOfflineStatus();
  if (!isSupported || (!isOffline && pendingCount === 0)) return null;

  return (
    <Animated.View entering={motion.fadeIn} style={styles.banner}>
      <View style={styles.text} accessible role="status" accessibilityLiveRegion="polite">
        {isOffline && (
          <View style={styles.titleLine}>
            <SymbolView
              name={{ ios: 'icloud.slash', android: 'cloud_off', web: 'cloud_off' }}
              size={ICON_SIZE}
              tintColor={palette.light.lateStrong}
              fallback={null}
            />
            <AppText variant="bodyStrong" tone="lateStrong">
              {OFFLINE_COPY.offlineTitle}
            </AppText>
          </View>
        )}
        {isOffline && <AppText tone="lateStrong">{savedAtLine(savedAt)}</AppText>}
        {pendingCount > 0 && <AppText tone="lateStrong">{waitingLine(pendingCount)}</AppText>}
      </View>
      {pendingCount > 0 && (
        <Button
          variant="secondary"
          label={OFFLINE_COPY.tryAgain}
          accessibilityLabel={OFFLINE_COPY.tryAgainLabel}
          onPress={syncNow}
        />
      )}
    </Animated.View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: c.lateBorder,
    backgroundColor: c.lateSoft,
  },
  text: { flexGrow: 1, flexShrink: 1, flexBasis: 200, gap: spacing.xs },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
