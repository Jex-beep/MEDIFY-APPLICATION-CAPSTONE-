import { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View, type HostInstance } from 'react-native';

import { palette } from '@/theme';

import { MedicinesScreen } from '../MedicinesScreen';

type DomNode = { setAttribute?: (name: string, value: string) => void };

/**
 * The list drawn behind the wide form (152–154): dimmed, not touchable, hidden from screen
 * readers, and `inert` on web so the keyboard cannot reach it (D12).
 */
export function FormBackdrop() {
  const ref = useRef<HostInstance>(null);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    (ref.current as unknown as DomNode | null)?.setAttribute?.('inert', '');
  }, []);

  return (
    <View
      ref={ref}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      aria-hidden>
      <MedicinesScreen isBackdrop />
      <View style={[StyleSheet.absoluteFill, styles.scrim]} />
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: palette.light.scrim },
});
