import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { NoticeBox } from '@/components/ui/NoticeBox';
import { attentionBody, attentionTitle, dismissLabel, OFFLINE_COPY } from '@/domain/offline-copy';
import { spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

import { useOfflineStatus } from './use-offline-status';

/**
 * "Needs your attention" (it-11 Step 10): a queued confirm or skip that Medify did not save,
 * or found already logged elsewhere. Each stays until the person dismisses it (D7).
 */
export function SyncAttentionList() {
  const motion = useMotion();
  const { isSupported, attention, dismiss } = useOfflineStatus();
  if (!isSupported || attention.length === 0) return null;

  return (
    <View style={styles.list}>
      {attention.map((item) => {
        const tone = item.kind === 'refused' ? 'alert' : 'info';
        return (
          <Animated.View key={item.requestId} entering={motion.fadeIn} exiting={motion.fadeOut}>
            <NoticeBox tone={tone} title={attentionTitle(item)}>
              <View style={styles.body}>
                <AppText tone={tone === 'alert' ? 'alertStrong' : 'infoStrong'}>{attentionBody(item)}</AppText>
                <View style={styles.action}>
                  <Button
                    variant="ghost"
                    label={OFFLINE_COPY.dismiss}
                    accessibilityLabel={dismissLabel(item)}
                    onPress={() => dismiss(item.requestId)}
                  />
                </View>
              </View>
            </NoticeBox>
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  body: { gap: spacing.sm },
  action: { alignSelf: 'flex-start' },
});
