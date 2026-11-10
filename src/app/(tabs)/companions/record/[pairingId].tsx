import { useLocalSearchParams } from 'expo-router';

import { isPairingId } from '@/features/companions/pairing-id';
import { PersonRecordScreen } from '@/features/record/PersonRecordScreen';

export default function PersonRecordRoute() {
  const { pairingId } = useLocalSearchParams<{ pairingId: string }>();
  // An id the backend could never have made is never looked up: it shows lost access.
  const safeId = isPairingId(pairingId) ? pairingId : '';
  return <PersonRecordScreen key={safeId} pairingId={safeId} />;
}
