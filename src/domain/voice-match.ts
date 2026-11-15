/**
 * Which of today's medicines a spoken phrase names (it-12 D10; FR-45).
 *
 * The rule is "never guess". A medicine is matched only when its whole name was heard, word for
 * word; there is no closest-sounding match, because many medicine names sound alike. If what
 * was heard could mean more than one medicine, the answer is "ambiguous" and the person taps
 * instead. A match only ever opens the confirmation prompt (FR-46); nothing here records a dose.
 */

export interface SpokenMedicine {
  id: string;
  name: string;
}

export type SpokenMatch =
  | { kind: 'none' }
  | { kind: 'ambiguous'; names: string[] }
  | { kind: 'match'; medicationId: string; name: string };

/** Only the recognizer's first few readings are considered. */
export const MAX_ALTERNATIVES = 5;
/** A name shorter than this (letters and digits) is too easy to hear by accident. */
export const MIN_NAME_LENGTH = 3;

/** Lower case, accents removed, anything that is not a letter or digit becomes a space. */
export function spokenWords(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter((word) => word.length > 0);
}

/** The name with its words run together: "Co-amoxiclav" and "co amoxiclav" are both "coamoxiclav". */
function nameKey(name: string): string {
  return spokenWords(name).join('');
}

/**
 * Whether `key` was heard as whole consecutive words. Words may be split or joined differently
 * from how the name is written ("b 12" for "B12"), but a name never matches part of a word.
 */
function isHeard(words: readonly string[], key: string): boolean {
  for (let start = 0; start < words.length; start += 1) {
    let joined = '';
    for (let end = start; end < words.length && joined.length < key.length; end += 1) {
      joined += words[end];
      if (joined === key) return true;
    }
  }
  return false;
}

interface Keyed extends SpokenMedicine {
  key: string;
}

/** Drops a heard medicine whose name is only part of a longer name that was also heard. */
function longestOnly(heard: readonly Keyed[]): Keyed[] {
  return heard.filter(
    (medicine) => !heard.some((other) => other.key.length > medicine.key.length && other.key.includes(medicine.key)),
  );
}

function sortedNames(medicines: readonly SpokenMedicine[]): string[] {
  return [...new Set(medicines.map((medicine) => medicine.name))].sort((a, b) => a.localeCompare(b));
}

export function matchSpokenMedicine(
  alternatives: readonly string[],
  medicines: readonly SpokenMedicine[],
): SpokenMatch {
  const keyed: Keyed[] = medicines
    .map((medicine) => ({ ...medicine, key: nameKey(medicine.name) }))
    .filter((medicine) => medicine.key.length >= MIN_NAME_LENGTH);

  // Every reading counts: if two readings name different medicines, that is ambiguous.
  const found = new Map<string, Keyed>();
  for (const alternative of alternatives.slice(0, MAX_ALTERNATIVES)) {
    const words = spokenWords(alternative);
    for (const medicine of longestOnly(keyed.filter((candidate) => isHeard(words, candidate.key)))) {
      found.set(medicine.id, medicine);
    }
  }

  const heard = [...found.values()];
  if (heard.length === 0) return { kind: 'none' };
  if (heard.length > 1) return { kind: 'ambiguous', names: sortedNames(heard) };

  // "Metformin" was heard, but there is also "Metformin XR": the person may have meant either.
  const [only] = heard;
  const longer = keyed.filter((other) => other.id !== only.id && other.key.includes(only.key));
  if (longer.length > 0) return { kind: 'ambiguous', names: sortedNames([only, ...longer]) };

  return { kind: 'match', medicationId: only.id, name: only.name };
}
