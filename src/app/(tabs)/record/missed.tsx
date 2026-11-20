import { useLocalSearchParams } from 'expo-router';

import { MissedDosesScreen } from '@/features/record/MissedDosesScreen';

export default function MissedDosesRoute() {
  // ?week=YYYY-MM-DD from the weekly report card (it-14); checked and clamped by the screen.
  const { week } = useLocalSearchParams<{ week?: string }>();
  const safeWeek = typeof week === 'string' ? week : undefined;
  return <MissedDosesScreen key={safeWeek ?? 'last'} week={safeWeek} />;
}
