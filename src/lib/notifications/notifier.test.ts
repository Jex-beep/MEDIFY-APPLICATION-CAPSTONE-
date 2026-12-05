import { UNSUPPORTED_NOTIFIER } from './notifier';

describe('UNSUPPORTED_NOTIFIER (it-10 D8: web and mock mode)', () => {
  it('reports no support, no permission and nothing scheduled, and every call is harmless', async () => {
    const n = UNSUPPORTED_NOTIFIER;
    expect(n.isSupported).toBe(false);
    expect(await n.getPermission()).toEqual({ isGranted: false, canAskAgain: false });
    expect(await n.requestPermission()).toEqual({ isGranted: false, canAskAgain: false });
    expect(await n.getExactAlarms()).toEqual({ isAllowed: true, canAsk: false });
    expect(await n.openExactAlarmSettings()).toEqual({ isAllowed: true, canAsk: false });
    expect(await n.listScheduled()).toEqual([]);
    expect(await n.listDelivered()).toEqual([]);
    await n.schedule({ identifier: 'x', title: 't', body: 'b', fireAt: new Date(0), data: {} });
    await n.cancel('x');
    await n.dismiss('x');
    await n.clearAll();
    const listener = jest.fn();
    n.onTap(listener)();
    expect(listener).not.toHaveBeenCalled();
  });
});
