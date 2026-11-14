import type { FlagStorage } from './onboarding-flag';

/** Web has no onboarding slides (it-8 D9): the landing page plays that part. Always seen. */
export const onboardingStorage: FlagStorage = {
  read: async () => true,
  write: async () => {},
};
