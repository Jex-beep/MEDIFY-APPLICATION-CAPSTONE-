import { Redirect } from 'expo-router';
import { Platform } from 'react-native';

import { LandingScreen } from '@/features/landing/LandingScreen';

/** The landing page (143, it-8 D9). Web only: the apps go straight to Log in. */
export default function HomeRoute() {
  if (Platform.OS !== 'web') return <Redirect href="/sign-in" />;
  return <LandingScreen />;
}
