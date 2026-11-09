import { Stack } from 'expo-router';

/**
 * Companions tab: the overview, people you look out for, one person's medicines and the
 * alerts inbox, as a stack inside the tab so the tab stays selected. Headers come from the
 * app shell, so the stack draws none.
 */
export default function CompanionsLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'fade' }} />;
}
