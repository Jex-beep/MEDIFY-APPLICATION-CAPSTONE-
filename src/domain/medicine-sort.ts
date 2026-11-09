import type { Medicine } from '@/data/types';

function byName(a: Medicine, b: Medicine): number {
  const x = a.name.toLowerCase();
  const y = b.name.toLowerCase();
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Active medicines by name, then stopped medicines by name (it-2 D6). Returns a new array. */
export function sortMedicines(medicines: readonly Medicine[]): Medicine[] {
  const active = medicines.filter((m) => m.stoppedAt === null).sort(byName);
  const stopped = medicines.filter((m) => m.stoppedAt !== null).sort(byName);
  return [...active, ...stopped];
}
