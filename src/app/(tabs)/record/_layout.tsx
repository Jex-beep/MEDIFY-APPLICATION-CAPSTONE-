import { Stack } from 'expo-router';

/**
 * Record tab: the summary, history, compare, patterns and missed doses, as a stack inside the
 * tab so the tab stays selected. Headers come from the app shell, so the stack draws none.
 */
export default function RecordLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'fade' }} />;
}
