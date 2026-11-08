import { useLocalSearchParams } from 'expo-router';

import { MedicineFormScreen } from '@/features/medicines/form/MedicineFormScreen';
import { isMedicineId } from '@/features/medicines/medicine-copy';

export default function EditMedicineRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // An id the backend could never have made is never looked up: it shows "not found".
  const safeId = isMedicineId(id) ? id : '';
  return <MedicineFormScreen key={safeId} mode={{ kind: 'edit', id: safeId }} />;
}
