import { Platform, StyleSheet, View } from 'react-native';

import { AppText, type AppTextProps } from '@/components/ui/AppText';
import type { OutcomeCounts } from '@/data/record-types';
import type { RecordRepository } from '@/data/repository';
import { countChange, OUTCOME_LABELS, OUTCOME_ORDER, percentChange, percentText } from '@/domain/record-copy';
import { onTimePercent } from '@/domain/record-outcome';
import type { DayRange } from '@/domain/record-range';
import { TodayError, TodaySkeleton } from '@/features/today/TodayStatus';
import { useCardWidth } from '@/hooks/use-card-width';
import { elevation, palette, radii, spacing } from '@/theme';

import { compareLayout, periodLabel, periodSpoken, type CompareLayout, type CompareMode } from './compare-layout';
import { useCompare } from './use-compare';

type Line = { key: string; name: string; a: string; b: string; change: string; isTotal?: boolean };

const TOTAL_NAME = 'Taken on time';
const IS_NATIVE = Platform.OS !== 'web';

/** A number or heading cell: one line; on a phone it shrinks a little rather than wrap (F8). */
function Cell({ children, ...rest }: AppTextProps) {
  return (
    <AppText
      {...rest}
      numberOfLines={1}
      adjustsFontSizeToFit={IS_NATIVE}
      minimumFontScale={IS_NATIVE ? 0.75 : undefined}
      style={styles.num}>
      {children}
    </AppText>
  );
}

/** A period heading: wraps at its spaces ("28 Dec 2026 – / 3 Jan 2027"), never cut or shrunk. */
function HeadCell({ children }: { children: string }) {
  return (
    <AppText style={styles.num} testID="compare-head">
      {children}
    </AppText>
  );
}

function Row({ line, showChange, spoken, isHead }: { line: Line; showChange: boolean; spoken: string; isHead?: boolean }) {
  const variant = line.isTotal ? 'bodyStrong' : 'body';
  const value = (text: string) => (isHead ? <HeadCell>{text}</HeadCell> : <Cell variant={variant}>{text}</Cell>);
  return (
    <View style={[styles.row, isHead && styles.headRow, line.isTotal && styles.total]} accessible
      accessibilityLabel={spoken}>
      <AppText variant={variant} style={styles.name}>{line.name}</AppText>
      {value(line.a)}
      {value(line.b)}
      {showChange && value(line.change)}
    </View>
  );
}

/** Narrowest cards and the largest text: one block per outcome, nothing side by side. */
function Block({ line, heads, spoken }: { line: Line; heads: [string, string]; spoken: string }) {
  const variant = line.isTotal ? 'bodyStrong' : 'body';
  return (
    <View style={[styles.block, line.isTotal && styles.total]} accessible accessibilityLabel={spoken}>
      <AppText variant="bodyStrong">{line.name}</AppText>
      <AppText variant={variant}>{`${heads[0]}: ${line.a}`}</AppText>
      <AppText variant={variant}>{`${heads[1]}: ${line.b}`}</AppText>
    </View>
  );
}

function lines(sa: OutcomeCounts, sb: OutcomeCounts): Line[] {
  const pa = onTimePercent(sa);
  const pb = onTimePercent(sb);
  return [
    ...OUTCOME_ORDER.map((o) => ({
      key: o,
      name: OUTCOME_LABELS[o],
      a: String(sa[o]),
      b: String(sb[o]),
      change: countChange(sa[o], sb[o]),
    })),
    { key: 'total', name: TOTAL_NAME, a: percentText(pa), b: percentText(pb), change: percentChange(pa, pb), isTotal: true },
  ];
}

function Body({ layout, mode, a, b, rows }: { layout: CompareLayout; mode: CompareMode; a: DayRange; b: DayRange; rows: Line[] }) {
  const heads: [string, string] = [periodLabel(mode, a, layout), periodLabel(mode, b, layout)];
  const spoken = (l: Line) => `${l.name}: ${l.a}, then ${l.b}. Change ${l.change}`;
  if (layout === 'stacked') {
    return <>{rows.map((l) => <Block key={l.key} line={l} heads={heads} spoken={spoken(l)} />)}</>;
  }
  const isWide = layout === 'wide';
  const head: Line = { key: 'head', name: isWide ? 'Period' : '', a: heads[0], b: heads[1], change: 'Change' };
  return (
    <>
      <Row line={head} showChange={isWide} isHead spoken={`Period: ${periodSpoken(a)}, then ${periodSpoken(b)}`} />
      {rows.map((l) => <Row key={l.key} line={l} showChange={isWide} spoken={spoken(l)} />)}
    </>
  );
}

type CompareTableProps = { repo: RecordRepository; mode: CompareMode; a: DayRange; b: DayRange };

/** The two periods' counts (158, 180). The layout follows the card's width and the text size. */
export function CompareTable({ repo, mode, a, b }: CompareTableProps) {
  const { state, reload } = useCompare(repo, a, b);
  const card = useCardWidth();
  const layout = compareLayout(card.effective);
  const content = () => {
    if (state.status === 'loading') return <TodaySkeleton />;
    if (state.status !== 'ready') return <TodayError message={state.message} onRetry={reload} />;
    const rows = lines(state.data[0].totals, state.data[1].totals);
    const total = rows[rows.length - 1];
    return (
      <>
        <View style={styles.card} testID={`compare-${layout}`}>
          <Body layout={layout} mode={mode} a={a} b={b} rows={rows} />
        </View>
        {layout !== 'wide' && <AppText variant="bodyStrong">{`${TOTAL_NAME}: ${total.change}`}</AppText>}
      </>
    );
  };
  // Measured on a frame that is always there, so the right layout is known before the data.
  return (
    <View style={styles.frame} onLayout={card.onLayout} testID="compare-frame">
      {content()}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  frame: { gap: spacing.lg },
  card: { borderRadius: radii.lg, backgroundColor: c.surface, boxShadow: elevation.card, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  block: {
    gap: spacing.xs,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  // Heads that wrap to two lines sit on the same baseline as the one-line heads.
  headRow: { alignItems: 'flex-end' },
  total: { backgroundColor: c.takenSoft, borderBottomWidth: 0 },
  name: { flex: 2, minWidth: 0 },
  num: { flex: 1, minWidth: 0, textAlign: 'right' },
});
