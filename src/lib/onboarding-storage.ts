import * as SecureStore from 'expo-secure-store';

import type { FlagStorage } from './onboarding-flag';

/** Keys may use letters, digits, ".", "-" and "_" (expo-secure-store, SDK 58). */
const KEY = 'medify.onboarding.seen';

/** Native: the onboarding flag in expo-secure-store (it-8 D11). Not a secret, just small and local. */
export const onboardingStorage: FlagStorage = {
  read: async () => (await SecureStore.getItemAsync(KEY)) === '1',
  write: () => SecureStore.setItemAsync(KEY, '1'),
};
