import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';

import { dataSource, isScenarioName, mockControls } from '@/data';
import { TodayScreen } from '@/features/today/TodayScreen';

export default function TodayRoute() {
  const { scenario } = useLocalSearchParams<{ scenario?: string }>();

  useEffect(() => {
    // Development aid: /?scenario=morning|evening|empty|medicines. Validated; ignored in
    // production and on Supabase (plan D1).
    if (!__DEV__ || dataSource !== 'mock' || !isScenarioName(scenario)) return;
    if (mockControls.currentScenario() !== scenario) mockControls.loadScenario(scenario);
  }, [scenario]);

  return <TodayScreen />;
}
