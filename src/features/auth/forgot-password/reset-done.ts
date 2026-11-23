/**
 * `/sign-in?reset=done`: the password was changed but the sign-in that follows did not go
 * through, so Log in says so (it-16 D8). Carries no number and no code.
 */
export const RESET_DONE_PARAM = 'done';

export const RESET_DONE_NOTICE = 'Your password was changed. Sign in with your new password.';
