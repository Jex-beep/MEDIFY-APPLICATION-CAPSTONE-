import { Redirect } from 'expo-router';
import { Platform } from 'react-native';

import { OnboardingScreen } from '@/features/onboarding/OnboardingScreen';

/** The first-launch slides (168, it-8 D11). Native only: the web has the landing page. */
export default function OnboardingRoute() {
  if (Platform.OS === 'web') return <Redirect href="/home" />;
  return <OnboardingScreen />;
}
