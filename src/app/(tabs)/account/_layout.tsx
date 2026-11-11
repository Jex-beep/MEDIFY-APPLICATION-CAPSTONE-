import { Stack } from 'expo-router';

/**
 * My Account inside the tabs (it-7 D5), so the app header and tab bar show as in 164 / 183. Its
 * trigger is hidden in the tab list, so no tab is highlighted here.
 */
export default function AccountLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'fade' }} />;
}
