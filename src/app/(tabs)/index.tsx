import { useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';

import { isScenarioName, mockControls } from '@/data';
import { TodayScreen } from '@/features/today/TodayScreen';

export default function TodayRoute() {
  const { scenario } = useLocalSearchParams<{ scenario?: string }>();

  useEffect(() => {
    // Development aid: /?scenario=morning|evening|empty. Validated; ignored in production.
    if (!__DEV__ || !isScenarioName(scenario)) return;
    if (mockControls.currentScenario() !== scenario) mockControls.loadScenario(scenario);
  }, [scenario]);

  return <TodayScreen />;
}
