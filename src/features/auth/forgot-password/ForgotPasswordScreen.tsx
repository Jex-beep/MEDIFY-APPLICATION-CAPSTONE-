import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { passwordResetRepository } from '@/data';
import type { PasswordResetRepository } from '@/data/auth/password-reset-repository';
import { maskPhone } from '@/lib/phone';

import { AuthLayout } from '../AuthLayout';
import { useAuth } from '../use-auth';
import { EnterCodeStep } from './EnterCodeStep';
import { NewPasswordStep } from './NewPasswordStep';
import { RequestCodeStep } from './RequestCodeStep';
import { RESET_DONE_PARAM } from './reset-done';

/** Held in this screen's state only: the number and code never go into the URL. */
type Step =
  | { kind: 'request'; carriedError: string | null }
  | { kind: 'verify'; phone: string }
  | { kind: 'password'; phone: string };

type ForgotPasswordScreenProps = {
  /** The tests pass a mock; the app uses the backend's in-memory second client. */
  repository?: PasswordResetRepository;
};

/**
 * "Forgot password?" (it-16 D8): number, code, new password. The code session lives on a
 * second client, so the app is still signed out until the ordinary sign-in at the end.
 */
export function ForgotPasswordScreen({ repository = passwordResetRepository }: ForgotPasswordScreenProps) {
  const auth = useAuth();
  const [step, setStep] = useState<Step>({ kind: 'request', carriedError: null });
  const [phoneText, setPhoneText] = useState('');

  // Leaving the screen (back, a link, the app's own redirect) drops any code session.
  useEffect(() => () => void repository.cancel(), [repository]);

  const backToSignIn = () => (router.canGoBack() ? router.back() : router.replace('/sign-in'));

  const startAgain = (carriedError: string | null) => {
    void repository.cancel();
    setStep({ kind: 'request', carriedError });
  };

  const signInWith = async (phone: string, password: string) => {
    const result = await auth.signIn({ phone, password, remember: true });
    // On success the route guard leaves the signed-out screens.
    if (!result.ok) router.replace({ pathname: '/sign-in', params: { reset: RESET_DONE_PARAM } });
  };

  if (step.kind === 'verify') {
    return (
      <AuthLayout
        title="Enter the code"
        subtitle={`If ${maskPhone(step.phone)} has a Medify account, we've texted it a 6-digit code.`}>
        <EnterCodeStep
          repository={repository}
          phone={step.phone}
          onVerified={() => setStep({ kind: 'password', phone: step.phone })}
          onDifferentNumber={() => startAgain(null)}
        />
      </AuthLayout>
    );
  }
  if (step.kind === 'password') {
    return (
      <AuthLayout title="Choose a new password">
        <NewPasswordStep repository={repository} onSaved={signInWith} onStartAgain={startAgain} />
      </AuthLayout>
    );
  }
  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter the mobile number of your Medify account. We'll text it a 6-digit code.">
      <RequestCodeStep
        // A new key when an error is carried back, so the step shows it afresh.
        key={step.carriedError ?? 'request'}
        repository={repository}
        phoneText={phoneText}
        onPhoneTextChange={setPhoneText}
        carriedError={step.carriedError}
        onSent={(phone) => setStep({ kind: 'verify', phone })}
        onBackToSignIn={backToSignIn}
      />
    </AuthLayout>
  );
}
