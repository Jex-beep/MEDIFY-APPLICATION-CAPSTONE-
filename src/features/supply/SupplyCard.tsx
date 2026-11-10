import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import type { SupplyItem, SupplyState } from '@/data/supply-types';
import { daysLeftText, REFILL_PROMPT } from '@/domain/supply-copy';
import { elevation, palette, radii, spacing } from '@/theme';

import { RefillEntry } from './RefillEntry';
import { ThresholdPicker, type SetThresholdCall } from './ThresholdPicker';
import type { RecordCountCall } from './use-refill-entry';

type SupplyCardProps = {
  item: SupplyItem;
  isWide: boolean;
  recordCount: RecordCountCall;
  setThreshold: SetThresholdCall;
};

const CHIP_TONE: Readonly<Record<SupplyState, ChipTone | null>> = {
  out: 'alert',
  low: 'alert',
  ok: 'taken',
  asNeeded: 'neutral',
  notCounted: null,
};

const NOT_COUNTED =
  'Not counted yet. Enter how many you have, and Medify will count down as you confirm each dose.';
const AS_NEEDED = "You take this when needed, so Medify can't tell how long it will last.";

function AlertLine({ text }: { text: string }) {
  return (
    <View style={styles.alertLine}>
      <SymbolView
        name={{ ios: 'exclamationmark.circle', android: 'error', web: 'error' }}
        size={18}
        tintColor={palette.light.alertStrong}
        fallback={null}
      />
      <AppText tone="alertStrong" variant="bodyStrong" style={styles.flex}>
        {text}
      </AppText>
    </View>
  );
}

/** What the card says about how long it will last, by state (D10 table). */
function SupplyDetail({ item }: { item: SupplyItem }) {
  switch (item.state) {
    case 'out':
      return <AlertLine text={`You have none left. ${REFILL_PROMPT}`} />;
    case 'low':
      return (
        <>
          {item.daysLeft !== null && <AppText tone="textMuted">{daysLeftText(item.daysLeft)}</AppText>}
          <AlertLine text={REFILL_PROMPT} />
        </>
      );
    case 'ok':
      return <AppText tone="textMuted">{daysLeftText(item.daysLeft)}</AppText>;
    case 'asNeeded':
      return <AppText tone="textMuted">{AS_NEEDED}</AppText>;
    default:
      return <AppText tone="textMuted">{NOT_COUNTED}</AppText>;
  }
}

/** One medicine on Supply (155 desktop rows, 179 mobile cards). */
export function SupplyCard({ item, isWide, recordCount, setThreshold }: SupplyCardProps) {
  const [isEntryOpen, setIsEntryOpen] = useState(false);
  /** A write that succeeded but could not be read back (D10: never silent). */
  const [notice, setNotice] = useState<string | null>(null);
  const tone = CHIP_TONE[item.state];
  const isFlagged = item.state === 'low' || item.state === 'out';
  const hasPicker = item.state !== 'notCounted' && !item.isAsNeeded;
  const chipLabel = item.state === 'out' ? 'None left' : `${item.remaining ?? 0} left`;
  const action =
    item.state === 'notCounted'
      ? { label: 'Enter how many you have', a11y: `Enter how many ${item.name} you have` }
      : { label: 'I collected a refill', a11y: `I collected a refill of ${item.name}` };

  return (
    <View style={[styles.card, isFlagged && styles.flagged]}>
      <View style={styles.header}>
        <AppText variant="heading" accessibilityRole="header" style={styles.flex}>
          {item.name}
        </AppText>
        {tone && <Chip label={chipLabel} tone={tone} isOutlined={isFlagged} />}
      </View>
      <View style={[styles.body, isWide && !isEntryOpen && styles.bodyWide]}>
        <View style={styles.detail}>
          <SupplyDetail item={item} />
        </View>
        {!isEntryOpen && (
          <Button
            label={action.label}
            accessibilityLabel={action.a11y}
            onPress={() => setIsEntryOpen(true)}
            style={isWide ? undefined : styles.fullWidth}
          />
        )}
      </View>
      {isEntryOpen && (
        <RefillEntry item={item} recordCount={recordCount} onClose={() => setIsEntryOpen(false)} />
      )}
      {notice && (
        <AppText tone="infoStrong" variant="bodyStrong" accessibilityLiveRegion="polite" role="status">
          {notice}
        </AppText>
      )}
      {hasPicker && (
        <View style={styles.warn}>
          <AppText variant="label">Warn me</AppText>
          <AppText tone="textMuted">Counted from how many doses you take a day.</AppText>
          <ThresholdPicker item={item} setThreshold={setThreshold} onSavedNotRefreshed={setNotice} />
        </View>
      )}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    boxShadow: elevation.card,
  },
  flagged: { borderColor: c.alertBorder },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  body: { gap: spacing.md },
  bodyWide: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  detail: { flexShrink: 1, gap: spacing.xs },
  alertLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  fullWidth: { alignSelf: 'stretch' },
  warn: { gap: spacing.xs, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: c.border },
});
