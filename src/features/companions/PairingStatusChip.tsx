import { Chip } from '@/components/ui/Chip';
import type { Pairing } from '@/data/companion-types';
import { pairingStatusLabel } from '@/domain/companion-copy';

/** "Active" / "Paused" / "Alerts paused" / "Account not active": the meaning is in the text. */
export function PairingStatusChip({ pairing }: { pairing: Pairing }) {
  const { label, tone } = pairingStatusLabel(pairing);
  return <Chip label={label} tone={tone} />;
}
