import { Stack } from 'expo-router';

/**
 * Signed-out screens: sign in, create account, check your phone (144–147), "Forgot password?"
 * (it-16 D8), plus the web landing page (143) and the native onboarding slides (168). No headers.
 */
export const unstable_settings = { initialRouteName: 'sign-in' };

export default function AuthGroupLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
      <Stack.Screen name="sign-in" />
      <Stack.Screen name="create-account" />
      <Stack.Screen name="verify" />
      <Stack.Screen name="forgot-password" />
      <Stack.Screen name="home" />
      <Stack.Screen name="onboarding" />
    </Stack>
  );
}
