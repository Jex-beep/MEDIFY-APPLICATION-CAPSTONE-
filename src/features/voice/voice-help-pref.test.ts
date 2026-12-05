import type { DevicePrefPort } from '@/lib/device-prefs';

import { voiceHelpKey, voiceHelpPref } from './voice-help-pref';

function fakePort(initial: Record<string, string> = {}): DevicePrefPort & { stored: Record<string, string> } {
  const stored = { ...initial };
  return {
    stored,
    read: async (key) => stored[key] ?? null,
    write: async (key, value) => {
      stored[key] = value;
    },
  };
}

const ROSA = 'a0000000-0000-4000-8000-000000000001';
const MIGUEL = 'a0000000-0000-4000-8000-000000000002';

describe('voiceHelpPref (it-19 D5, per account)', () => {
  it('is not hidden for an account that never pressed "Got it"', async () => {
    expect(await voiceHelpPref(ROSA, fakePort()).isHidden()).toBe(false);
  });

  it("remembers 'Got it' under that account's own key", async () => {
    const port = fakePort();
    const pref = voiceHelpPref(ROSA, port);
    await pref.hide();
    expect(port.stored[`medify.voice.helpHidden.${ROSA}`]).toBe('1');
    expect(await pref.isHidden()).toBe(true);
  });

  it("does not carry one account's 'Got it' to another account on the same phone", async () => {
    const port = fakePort();
    await voiceHelpPref(ROSA, port).hide();
    expect(await voiceHelpPref(MIGUEL, port).isHidden()).toBe(false);
  });

  it('ignores the old device-wide key', async () => {
    expect(await voiceHelpPref(ROSA, fakePort({ 'medify.voice.helpHidden': '1' })).isHidden()).toBe(false);
  });

  it('treats any other stored value as not hidden', async () => {
    const port = fakePort({ [voiceHelpKey(ROSA)]: 'yes' });
    expect(await voiceHelpPref(ROSA, port).isHidden()).toBe(false);
  });

  it('never hides or saves while no account is known', async () => {
    const port = fakePort();
    const pref = voiceHelpPref(null, port);
    await pref.hide();
    expect(port.stored).toEqual({});
    expect(await pref.isHidden()).toBe(false);
  });

  it('keeps store keys to safe characters', () => {
    expect(voiceHelpKey('a b/c')).toBe('medify.voice.helpHidden.a_b_c');
  });
});
