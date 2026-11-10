import type { SupplyItem } from '@/data/supply-types';

/** Supply wording (it-5 D7, D9, D10). Pure, so the cards, banner and dialog agree. */

export const THRESHOLD_OPTIONS = [2, 3, 5, 7] as const;
export const DEFAULT_THRESHOLD = 3;
export const REFILL_PROMPT = 'Time to arrange a refill.';

/** "tablet(s)", "capsule(s)", otherwise "dose(s)": one unit is one dose (D1). */
export function unitWord(form: string, n: number): string {
  const lower = form.toLowerCase();
  const base = lower.includes('tablet') ? 'tablet' : lower.includes('capsule') ? 'capsule' : 'dose';
  return n === 1 ? base : `${base}s`;
}

/** Card estimate: days under two weeks, then weeks. */
export function daysLeftText(days: number | null): string | null {
  if (days === null) return null;
  if (days < 1) return 'Less than a day left';
  if (days < 2) return 'About 1 day left';
  if (days < 14) return `About ${Math.floor(days)} days left`;
  const weeks = Math.floor(days / 7);
  return `About ${weeks} ${weeks === 1 ? 'week' : 'weeks'} left`;
}

/** Days only, as in mockups 156 and 175 ("About 30 days left"). */
function daysOnlyText(days: number): string {
  if (days < 1) return 'Less than a day left';
  if (days < 2) return 'About 1 day left';
  return `About ${Math.floor(days)} days left`;
}

/** "3 days before it runs out" */
export function thresholdLabel(days: number): string {
  return `${days} ${days === 1 ? 'day' : 'days'} before it runs out`;
}

/** The option label in the picker; the default carries "(recommended)". */
export function thresholdOptionLabel(days: number): string {
  return days === DEFAULT_THRESHOLD ? `${thresholdLabel(days)} (recommended)` : thresholdLabel(days);
}

/** "Refill saved" (156), or "Supply saved" for the first count (D10). */
export function refillSavedText(item: SupplyItem, isFirstCount: boolean): { title: string; body: string } {
  const count = item.remaining ?? 0;
  const have = `You now have ${count} ${unitWord(item.form, count)} of ${item.name}.`;
  const estimate =
    item.isAsNeeded || item.daysLeft === null ? '' : ` ${daysOnlyText(item.daysLeft)}.`;
  return { title: isFirstCount ? 'Supply saved' : 'Refill saved', body: `${have}${estimate}` };
}

const MAX_NAMED = 3;

function nameList(names: readonly string[]): string {
  if (names.length > MAX_NAMED) {
    return `${names.slice(0, MAX_NAMED).join(', ')} and ${names.length - MAX_NAMED} more`;
  }
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export interface BannerText {
  title: string;
  body: string;
  /** Alert tone when anything has run out; info otherwise. */
  isAlert: boolean;
}

/** The Today banner (D7) for the items that are low or out, or null when none are. */
export function bannerText(items: readonly SupplyItem[]): BannerText | null {
  const flagged = items.filter((i) => i.state === 'low' || i.state === 'out');
  if (flagged.length === 0) return null;
  const isAlert = flagged.some((i) => i.state === 'out');
  if (flagged.length === 1) {
    const [only] = flagged;
    if (only.state === 'out') return { title: `${only.name} has run out`, body: REFILL_PROMPT, isAlert };
    const days = daysLeftText(only.daysLeft);
    return {
      title: `${only.name} is running low`,
      body: days ? `${days}. ${REFILL_PROMPT}` : REFILL_PROMPT,
      isAlert,
    };
  }
  return {
    title: `${flagged.length} medicines are running low`,
    body: `${nameList(flagged.map((i) => i.name))}. ${REFILL_PROMPT}`,
    isAlert,
  };
}

/** Tab badge label (D7): counts medicines running low or run out. */
export function supplyBadgeLabel(count: number): string {
  return `Supply, ${count} need a refill`;
}
