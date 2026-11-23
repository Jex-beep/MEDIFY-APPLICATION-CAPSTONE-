import { SLIDES } from './onboarding-copy';

describe('onboarding copy (it-16 D7)', () => {
  it('the companion slide says alerts come in Medify and by text message', () => {
    const slide = SLIDES.find((s) => s.art === 'companion');
    expect(slide?.body).toBe(
      "Pair with a family member or someone you trust. If a dose isn't confirmed in time, they get an alert in Medify and by text message, so you're not on your own.",
    );
  });

  it('promises no reminders by text', () => {
    SLIDES.forEach((s) => expect(s.body).not.toMatch(/SMS|reminder/i));
  });
});
