import { doseId, OWNER } from '@/domain/reminder-test-helpers';
import { reminderId } from '@/domain/reminders';

import { setup } from './reminder-controller-test-helpers';

const ID1 = reminderId(doseId(1));
const ID2 = reminderId(doseId(2));
const NOT_ALLOWED = { isAllowed: false, canAsk: true };
const ALLOWED = { isAllowed: true, canAsk: true };

describe('reminder controller: exact alarms (it-19 D1, F1)', () => {
  it('reads "Alarms & reminders" on every run and reports it', async () => {
    const t = setup();
    t.state.exact = NOT_ALLOWED;
    await t.controller.bind(OWNER);
    expect(t.controller.getState().exactAlarms).toBe('notAllowed');
    t.state.exact = ALLOWED;
    await t.controller.sync();
    expect(t.controller.getState().exactAlarms).toBe('allowed');
    expect(t.notifier.getExactAlarms).toHaveBeenCalledTimes(2);
  });

  it('starts as unknown', () => {
    expect(setup().controller.getState().exactAlarms).toBe('unknown');
  });

  it('a failed read gives "unknown" and changes no reminder', async () => {
    const t = setup();
    await t.controller.bind(OWNER);
    t.notifier.getExactAlarms.mockRejectedValueOnce(new Error('bridge'));
    await t.controller.sync();
    expect(t.controller.getState().exactAlarms).toBe('unknown');
    expect(t.notifier.schedule).toHaveBeenCalledTimes(2);
    expect(t.notifier.cancel).not.toHaveBeenCalled();
    expect(t.ids()).toEqual([ID1, ID2]);
  });

  it('not allowed and no way to ask (an older build) is "unknown": no card, nothing to press', async () => {
    const t = setup();
    t.state.exact = { isAllowed: false, canAsk: false };
    await t.controller.bind(OWNER);
    expect(t.controller.getState().exactAlarms).toBe('unknown');
  });

  it('replaces every reminder once when access is allowed, so each becomes exact', async () => {
    const t = setup();
    t.state.exact = NOT_ALLOWED;
    await t.controller.bind(OWNER);
    const before = t.scheduled.get(ID1)?.data.sig;
    t.state.exact = ALLOWED;
    await t.controller.sync();
    expect(t.notifier.cancel).toHaveBeenCalledTimes(2);
    expect(t.notifier.schedule).toHaveBeenCalledTimes(4);
    expect(t.scheduled.get(ID1)?.data.sig).not.toBe(before);
    await t.controller.sync();
    expect(t.notifier.schedule).toHaveBeenCalledTimes(4);
  });

  it('allowExactAlarms opens the setting, never shows busy, and syncs after', async () => {
    const t = setup();
    t.state.exact = NOT_ALLOWED;
    t.state.exactAfterOpen = ALLOWED;
    await t.controller.bind(OWNER);
    const seen: boolean[] = [];
    const stop = t.controller.subscribe(() => seen.push(t.controller.getState().isBusy));
    await t.controller.allowExactAlarms();
    stop();
    expect(t.notifier.openExactAlarmSettings).toHaveBeenCalledTimes(1);
    expect(seen).not.toContain(true);
    expect(t.controller.getState()).toMatchObject({ exactAlarms: 'allowed', isBusy: false });
  });

  it('allowExactAlarms still syncs when the setting cannot be opened', async () => {
    const t = setup();
    await t.controller.bind(OWNER);
    t.notifier.openExactAlarmSettings.mockRejectedValueOnce(new Error('not declared'));
    await expect(t.controller.allowExactAlarms()).resolves.toBeUndefined();
    expect(t.notifier.getExactAlarms).toHaveBeenCalledTimes(2);
  });

  it('leaves the app usable when the setting never answers (taken away there)', async () => {
    const t = setup();
    await t.controller.bind(OWNER);
    t.notifier.openExactAlarmSettings.mockReturnValueOnce(new Promise(() => {}));
    void t.controller.allowExactAlarms();
    expect(t.controller.getState().isBusy).toBe(false);
    await t.controller.sync();
    expect(t.notifier.getExactAlarms).toHaveBeenCalledTimes(2);
  });
});
