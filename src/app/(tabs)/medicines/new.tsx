import { MedicineFormScreen } from '@/features/medicines/form/MedicineFormScreen';

export default function NewMedicineRoute() {
  return <MedicineFormScreen mode={{ kind: 'add' }} />;
}
