import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { VOICE_COPY } from '@/domain/voice-copy';
import { elevation, layout, palette, radii, spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

import type { VoiceState } from './use-voice';
import { voicePrivacyText } from './voice-platform-copy';

type VoiceBarProps = {
  state: VoiceState;
  /** The medicine whose prompt voice opened (184), while that prompt is open. */
  heardName: string | null;
  onStart: () => void;
  onStop: () => void;
};

/**
 * The voice bar at the bottom of Today (184; it-12 D12). Listening starts only on a press of
 * "Say a medicine". The first press does not listen: it shows what happens to the sound
 * (VOICE_COPY.privacy in the browser, VOICE_COPY.privacyPhone on the phone; it-18 D6), so it can
 * be read before any sound leaves the device, and the next press starts. It never records anything: a heard name only opens the dose's prompt.
 */
export function VoiceBar({ state, heardName, onStart, onStop }: VoiceBarProps) {
  const motion = useMotion();
  const [hasSeenPrivacy, setHasSeenPrivacy] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const isListening = state === 'listening';

  const press = () => {
    if (!hasSeenPrivacy) {
      setHasSeenPrivacy(true);
      return;
    }
    setHasStarted(true);
    onStart();
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.bar}>
        <Animated.View key={state} entering={motion.fadeIn} style={styles.row}>
          {isListening ? (
            <>
              <View style={styles.dot} accessible={false} />
              <View style={styles.text} role="status" accessibilityLiveRegion="polite">
                <AppText variant="bodyStrong">{VOICE_COPY.listening}</AppText>
                <AppText tone="textMuted">{VOICE_COPY.listeningHint}</AppText>
              </View>
              <Button variant="secondary" label={VOICE_COPY.stop} onPress={onStop} />
            </>
          ) : (
            <>
              <Button
                label={VOICE_COPY.start}
                accessibilityLabel={VOICE_COPY.startLabel}
                onPress={press}
                style={styles.start}
              />
              {heardName && (
                <AppText tone="primary" style={styles.heard} numberOfLines={1}>
                  {heardName}
                </AppText>
              )}
            </>
          )}
        </Animated.View>
      </View>
      {hasSeenPrivacy && (
        <View style={styles.privacy} role="status" accessibilityLiveRegion="polite">
          <AppText tone="textMuted">{voicePrivacyText()}</AppText>
          {!hasStarted && <AppText variant="bodyStrong">{VOICE_COPY.privacyThenPress}</AppText>}
        </View>
      )}
    </View>
  );
}

const c = palette.light;
const DOT_SIZE = 14;

const styles = StyleSheet.create({
  wrap: {
    width: '100%',
    maxWidth: layout.singleColumn,
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    gap: spacing.sm,
    backgroundColor: c.background,
  },
  bar: {
    padding: spacing.sm,
    paddingLeft: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    boxShadow: elevation.card,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  dot: { width: DOT_SIZE, height: DOT_SIZE, borderRadius: radii.pill, backgroundColor: c.primary },
  text: { flex: 1 },
  start: { flexShrink: 1 },
  heard: { flex: 1, textAlign: 'right' },
  privacy: { paddingHorizontal: spacing.sm, gap: spacing.xs },
});
