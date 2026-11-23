/**
 * Every string on the web landing page (143, it-8 D10), kept here so it can be checked: no
 * claims Medify cannot keep (no store listings or compliance badges). Companion alerts are also
 * texted (it-16 D7), described as deployed like the "Before you accept" text.
 */

export const PAGE_TITLE = 'Medify — medication tracking with companion alerts';

export const NAV_LINKS = [
  { id: 'features', label: 'Features' },
  { id: 'how', label: 'How it works' },
  { id: 'app', label: 'Get the app' },
] as const;

export type SectionId = (typeof NAV_LINKS)[number]['id'];

export const HERO = {
  headingStart: 'Medication tracking with companion alerts for ',
  headingAccent: 'independent adults',
  lead: "Medify keeps your medicine schedule, lets you confirm each dose, and tells a companion you choose when a dose isn't confirmed in time — so you stay independent without being on your own.",
  checklist: ['Web and Android', 'Companion alerts in the app', 'Confirm each dose', 'Delete your data any time'],
  seeFeatures: 'See the features',
  createAccount: 'Create account',
} as const;

export const FEATURES_HEADING = 'Built around your independence';
export const FEATURES_LEAD = 'Every feature helps you manage your own medicines, with someone you trust able to help when it matters.';

export const FEATURES = [
  {
    title: "Today's doses at a glance",
    body: 'Your medicines grouped by morning, afternoon and evening, with a confirm button that opens when a dose is due.',
  },
  {
    title: 'Companion alerts',
    body: "If a dose isn't confirmed in time, the companion you chose gets an alert in Medify and by text message that names the medicine.",
  },
  {
    title: 'Calendar file',
    body: 'Save your schedule as a file for Google Calendar, Apple Calendar or Outlook. Medify never reads your calendar.',
  },
  {
    title: "Confirm, don't guess",
    body: 'A dose counts only when you confirm it, and a second confirmation too soon is blocked to help prevent a double dose.',
  },
  {
    title: 'Private by design',
    body: 'Each account sees only its own records. Administrators manage accounts but cannot see medicines or doses. You can delete your account and records.',
  },
  {
    title: 'Phone or computer',
    body: 'Use Medify in your web browser, or on Android.',
  },
] as const;

export const HOW_HEADING = 'From a scheduled dose to a companion alert';
export const HOW_STEPS = [
  'You add your medicines and times.',
  'You invite a companion, and they accept.',
  'When a dose is due, you confirm it on Today.',
  "If it isn't confirmed in time, your companion gets an alert in Medify and by text message.",
] as const;

export const PROBLEM_HEADING = 'Missed doses are not only about forgetting.';
export const PROBLEM_POINTS = [
  { number: '01', text: 'After the consultation, no one sees whether doses were taken.' },
  { number: '02', text: 'Alarms remind, but keep no record of what was taken.' },
  { number: '03', text: 'A trusted person can help — by checking in, not by pressuring.' },
] as const;
export const PROBLEM_SOURCE = 'From interviews with health workers at RHU Sto. Domingo.';

export const GET_APP = {
  heading: 'Keep track of every dose, with someone in your corner.',
  useWeb: 'Use the web app',
  apkLink: 'Download the Android app (APK)',
  apkPending: 'The Android app is being tested. Ask the Medify team for a test copy.',
} as const;

export const FOOTER = {
  tagline: 'Medication tracking with companion alerts for independent adults.',
  disclaimer: 'Medify is not a medical device and gives no medical advice.',
  project: 'A capstone project of the School of Computing, Holy Angel University.',
} as const;

export function copyright(year: number): string {
  return `© ${year} Medify.`;
}

/** Every visible string, for the honesty check. */
export function allLandingText(): string[] {
  return [
    PAGE_TITLE,
    ...NAV_LINKS.map((l) => l.label),
    HERO.headingStart + HERO.headingAccent,
    HERO.lead,
    ...HERO.checklist,
    FEATURES_HEADING,
    FEATURES_LEAD,
    ...FEATURES.flatMap((f) => [f.title, f.body]),
    HOW_HEADING,
    ...HOW_STEPS,
    PROBLEM_HEADING,
    ...PROBLEM_POINTS.map((p) => p.text),
    PROBLEM_SOURCE,
    ...Object.values(GET_APP),
    ...Object.values(FOOTER),
  ];
}
