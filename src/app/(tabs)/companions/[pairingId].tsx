import { useLocalSearchParams } from 'expo-router';

import { isPairingId } from '@/features/companions/pairing-id';
import { PersonMedicinesScreen } from '@/features/companions/PersonMedicinesScreen';

export default function PersonMedicinesRoute() {
  const { pairingId } = useLocalSearchParams<{ pairingId: string }>();
  // An id the backend could never have made is never looked up: it shows lost access.
  const safeId = isPairingId(pairingId) ? pairingId : '';
  return <PersonMedicinesScreen key={safeId} pairingId={safeId} />;
}
