import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View, type HostInstance } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppIcon } from '@/components/ui/AppIcon';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { VOICE_COPY } from '@/domain/voice-copy';
import { elevation, layout, palette, radii, spacing, touch } from '@/theme';
import { useMotion } from '@/theme/motion';

import type { VoiceState } from './use-voice';
import { voiceHelpPref, type VoiceHelpPref } from './voice-help-pref';
import { voicePrivacyText } from './voice-platform-copy';

type VoiceBarProps = {
  state: VoiceState;
  /** The medicine whose prompt voice opened (184), while that prompt is open. */
  heardName: string | null;
  onStart: () => void;
  onStop: () => void;
  /** The signed-in account: "Got it" is remembered per account on this device. */
  accountId: string | null;
  /** Where "Got it" is remembered; the device preferences unless a test passes a fake. */
  helpPref?: VoiceHelpPref;
};

/** Why the help is open: the account's first mic press here, or the "About voice" button. */
type HelpReason = 'firstPress' | 'about' | null;

const MIC_SIZE = 56;
const MIC_ICON = 24;
const INFO_ICON = 22;

function focusOn(node: HostInstance | null) {
  if (!node) return;
  if (Platform.OS === 'web') (node as HostInstance & { focus?: () => void }).focus?.();
  else if (typeof AccessibilityInfo.sendAccessibilityEvent === 'function') {
    AccessibilityInfo.sendAccessibilityEvent(node, 'focus');
  }
}

/**
 * The voice bar at the bottom of Today (184; it-12 D12; it-19 D5). A round mic button and an
 * "About voice" button. Privacy first (it-18 D6): until the help has been closed with "Got it"
 * for this account on this device, the first mic press only shows what happens to the sound,
 * and the next press starts. It never records anything: a heard name only opens the dose's prompt.
 */
export function VoiceBar({ state, heardName, onStart, onStop, accountId, helpPref: givenPref }: VoiceBarProps) {
  const accountPref = useMemo(() => voiceHelpPref(accountId), [accountId]);
  const helpPref = givenPref ?? accountPref;
  const motion = useMotion();
  const [isHelpClosed, setIsHelpClosed] = useState(false);
  const [helpReason, setHelpReason] = useState<HelpReason>(null);
  const [hasPressed, setHasPressed] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const gotItRef = useRef<HostInstance>(null);
  const micRef = useRef<HostInstance>(null);
  const isListening = state === 'listening';

  useEffect(() => {
    let isCurrent = true;
    helpPref
      .isHidden()
      .then((isHidden) => {
        if (isCurrent && isHidden) setIsHelpClosed(true);
      })
      // Unreadable: keep the help on the first press, which is the privacy-safe side.
      .catch(() => undefined);
    return () => {
      isCurrent = false;
    };
  }, [helpPref]);

  useEffect(() => {
    if (helpReason) focusOn(gotItRef.current);
  }, [helpReason]);

  const press = () => {
    if (!isHelpClosed && !hasPressed) {
      setHasPressed(true);
      setHelpReason('firstPress');
      return;
    }
    setHasPressed(true);
    setHasStarted(true);
    onStart();
  };

  const gotIt = () => {
    setHelpReason(null);
    setIsHelpClosed(true);
    // Focus goes back to the mic, so the next step is one tap away (the panel's button is gone).
    focusOn(micRef.current);
    // Not saved: the help simply shows again on the next visit.
    helpPref.hide().catch(() => undefined);
  };

  const idle = (
    <>
      <PressableScale
        hostRef={micRef}
        accessibilityRole="button"
        accessibilityLabel={VOICE_COPY.startLabel}
        onPress={press}
        style={styles.mic}
        pressedStyle={styles.micPressed}>
        <AppIcon name={{ ios: 'mic.fill', android: 'mic', web: 'mic' }} size={MIC_ICON} tintColor={palette.light.onPrimary} />
      </PressableScale>
      <AppText tone={heardName ? 'primary' : 'textMuted'} variant={heardName ? 'bodyStrong' : 'body'} style={styles.text}
        numberOfLines={heardName ? 1 : undefined}>
        {heardName ?? VOICE_COPY.start}
      </AppText>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={VOICE_COPY.aboutVoice}
        onPress={() => setHelpReason((reason) => reason ?? 'about')}
        style={styles.info}
        pressedStyle={styles.infoPressed}>
        <AppIcon name={{ ios: 'info.circle', android: 'info', web: 'info' }} size={INFO_ICON} tintColor={palette.light.primary} />
      </PressableScale>
    </>
  );

  const listening = (
    <>
      <View style={styles.dot} accessible={false} />
      <View style={styles.text} role="status" accessibilityLiveRegion="polite">
        <AppText variant="bodyStrong">{VOICE_COPY.listening}</AppText>
        <AppText tone="textMuted">{VOICE_COPY.listeningHint}</AppText>
      </View>
      <Button variant="secondary" label={VOICE_COPY.stop} onPress={onStop} />
    </>
  );

  return (
    <View style={styles.wrap}>
      <View style={styles.bar}>
        <Animated.View key={state} entering={motion.fadeIn} style={styles.row}>
          {isListening ? listening : idle}
        </Animated.View>
      </View>
      {helpReason && (
        <Animated.View entering={motion.fadeIn} style={styles.help} role="status" accessibilityLiveRegion="polite"
          testID="voice-help">
          <AppText>{voicePrivacyText()}</AppText>
          {helpReason === 'firstPress' && !hasStarted && (
            <AppText variant="bodyStrong">{VOICE_COPY.privacyThenPress}</AppText>
          )}
          <Button variant="secondary" label={VOICE_COPY.gotIt} onPress={gotIt} hostRef={gotItRef} style={styles.gotIt} />
        </Animated.View>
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
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    boxShadow: elevation.card,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: MIC_SIZE },
  mic: {
    width: MIC_SIZE,
    height: MIC_SIZE,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.primary,
  },
  micPressed: { backgroundColor: c.primaryPressed },
  info: {
    width: touch.min,
    height: touch.min,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoPressed: { backgroundColor: c.surfaceMuted },
  dot: { width: DOT_SIZE, height: DOT_SIZE, marginLeft: spacing.sm, borderRadius: radii.pill, backgroundColor: c.primary },
  text: { flex: 1 },
  help: {
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: radii.md,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  gotIt: { alignSelf: 'flex-start' },
});
