import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { useFonts } from 'expo-font';
import { DefaultTheme, Stack, ThemeProvider, type Theme } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { dataSource } from '@/data';
import { DEVICE_TEXT_SIZE_STORE } from '@/features/account/text-size-store';
import { AccountUnavailableScreen } from '@/features/auth/AccountUnavailableScreen';
import { AuthProvider } from '@/features/auth/AuthProvider';
import { ConfigErrorScreen } from '@/features/auth/ConfigErrorScreen';
import { routeAccess } from '@/features/auth/route-guards';
import { useAuth } from '@/features/auth/use-auth';
import { ReminderBridge } from '@/features/reminders/ReminderBridge';
import { loadOnboardingSeen, useOnboardingSeen } from '@/lib/onboarding-flag';
import { onboardingStorage } from '@/lib/onboarding-storage';
import { palette, TextScaleProvider, useTextScale } from '@/theme';

SplashScreen.preventAutoHideAsync();

const IS_WEB = Platform.OS === 'web';

const navigationTheme: Theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: palette.light.background,
    card: palette.light.headerBg,
    primary: palette.light.primary,
    text: palette.light.text,
    border: palette.light.border,
  },
};

/**
 * Route guarding (plan D11) with Stack.Protected and SDK 58 `redirectTo`. Each screen exists in
 * exactly one group. A guard turning false also removes that group's history, so browser Back
 * after sign-out cannot show data.
 */
function RootStack({ isFontsReady }: { isFontsReady: boolean }) {
  const { status, needsWelcome, profile } = useAuth();
  const onboarding = useOnboardingSeen();
  // it-19 D8: the stored text size is read in the same gate as the fonts, so text never jumps.
  const { isReady: isTextSizeReady } = useTextScale();
  // it-8 D9: after a sign-out, Log in (with its notices), never the landing page or the slides.
  // Adjusted during render, as React recommends for state derived from a change.
  const [hasBeenSignedIn, setHasBeenSignedIn] = useState(false);
  if (status === 'signedIn' && !hasBeenSignedIn) setHasBeenSignedIn(true);
  const access = routeAccess(
    { status, needsWelcome, profile },
    { platform: IS_WEB ? 'web' : 'native', hasSeenOnboarding: onboarding === 'seen', hasBeenSignedIn },
  );
  // Native also waits for the onboarding flag, so the first screen does not jump.
  const isReady =
    isFontsReady && isTextSizeReady && status !== 'loading' && (IS_WEB || onboarding !== 'loading');

  useEffect(() => {
    loadOnboardingSeen(onboardingStorage);
  }, []);

  useEffect(() => {
    // If the fonts fail, the app still starts with system fonts.
    if (isReady) SplashScreen.hide();
  }, [isReady]);

  if (!isReady) return null;
  if (status === 'unavailable') return <AccountUnavailableScreen />;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={access.tabs} redirectTo={access.tabsRedirect}>
        <Stack.Screen name="(tabs)" />
      </Stack.Protected>
      {/* it-7 D6: administrators see only these screens; everyone else is sent to Today. */}
      <Stack.Protected guard={access.admin} redirectTo={access.adminRedirect}>
        <Stack.Screen name="admin" />
      </Stack.Protected>
      <Stack.Protected guard={access.welcome} redirectTo={access.welcomeRedirect}>
        <Stack.Screen name="welcome" />
      </Stack.Protected>
      <Stack.Protected guard={access.auth} redirectTo={access.authRedirect}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [isLoaded, error] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });
  const isFontsReady = isLoaded || error !== null;
  const isMisconfigured = dataSource === 'misconfigured';

  useEffect(() => {
    if (isMisconfigured && isFontsReady) SplashScreen.hide();
  }, [isMisconfigured, isFontsReady]);

  if (isMisconfigured) {
    return (
      <SafeAreaProvider>
        <ConfigErrorScreen />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <TextScaleProvider store={DEVICE_TEXT_SIZE_STORE}>
        <ThemeProvider value={navigationTheme}>
          <AuthProvider>
            {/* Dose reminders follow the session (it-10): bound, cleared and tapped through here. */}
            <ReminderBridge />
            <RootStack isFontsReady={isFontsReady} />
          </AuthProvider>
          <StatusBar style="dark" />
        </ThemeProvider>
      </TextScaleProvider>
    </SafeAreaProvider>
  );
}
