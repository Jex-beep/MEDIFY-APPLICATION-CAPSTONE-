import { Stack } from 'expo-router';

/** Signed-out screens: sign in, create account, check your phone. No headers (144–147). */
export const unstable_settings = { initialRouteName: 'sign-in' };

export default function AuthGroupLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
      <Stack.Screen name="sign-in" />
      <Stack.Screen name="create-account" />
      <Stack.Screen name="verify" />
    </Stack>
  );
}
