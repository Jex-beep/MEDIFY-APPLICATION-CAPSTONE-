/**
 * The three first-launch slides (168, it-8 D11). Rewritten (C59): Medify sends no texts and no
 * push reminders, so the slides promise neither.
 */
export type SlideArt = 'schedule' | 'companion' | 'confirm';

export interface Slide {
  title: string;
  body: string;
  art: SlideArt;
}

export const SLIDES: readonly Slide[] = [
  {
    title: 'Welcome to Medify',
    body: 'Set your medication schedule once. Medify shows what to take each day, grouped by morning, afternoon and evening.',
    art: 'schedule',
  },
  {
    title: 'Stay connected',
    body: "Pair with a family member or someone you trust. If a dose isn't confirmed in time, they see an alert in Medify, so you're not on your own.",
    art: 'companion',
  },
  {
    title: 'Confirm every dose',
    body: 'Mark each dose as taken. Medify records it once and blocks a second confirmation too soon, which helps prevent a double dose.',
    art: 'confirm',
  },
];

export function stepText(step: number, total: number): string {
  return `Step ${step} of ${total}`;
}
