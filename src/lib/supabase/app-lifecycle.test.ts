import { watchAppLifecycle, type LifecycleTargets } from './app-lifecycle';

function handlers() {
  return { onForeground: jest.fn(), startAutoRefresh: jest.fn(), stopAutoRefresh: jest.fn() };
}

describe('watchAppLifecycle (plan D10)', () => {
  it('native: active restarts refresh and reloads; background stops refresh', () => {
    let listener: (state: string) => void = () => {};
    const remove = jest.fn();
    const targets: LifecycleTargets = {
      platform: 'native',
      appState: {
        addEventListener: (_type, fn) => {
          listener = fn;
          return { remove };
        },
      },
    };
    const h = handlers();
    const stop = watchAppLifecycle(targets, h);

    listener('background');
    expect(h.stopAutoRefresh).toHaveBeenCalledTimes(1);
    listener('active');
    expect(h.startAutoRefresh).toHaveBeenCalledTimes(1);
    expect(h.onForeground).toHaveBeenCalledTimes(1);

    stop();
    expect(remove).toHaveBeenCalled();
  });

  it('web: a tab becoming visible reloads; cleanup removes the listener', () => {
    let listener: () => void = () => {};
    const doc = {
      visibilityState: 'hidden',
      addEventListener: jest.fn((_type: 'visibilitychange', fn: () => void) => {
        listener = fn;
      }),
      removeEventListener: jest.fn(),
    };
    const h = handlers();
    const stop = watchAppLifecycle(
      { platform: 'web', appState: { addEventListener: jest.fn() }, document: doc },
      h,
    );

    listener();
    expect(h.onForeground).not.toHaveBeenCalled();
    doc.visibilityState = 'visible';
    listener();
    expect(h.onForeground).toHaveBeenCalledTimes(1);
    expect(h.startAutoRefresh).not.toHaveBeenCalled();

    stop();
    expect(doc.removeEventListener).toHaveBeenCalledWith('visibilitychange', listener);
  });

  it('web without a document does nothing', () => {
    const stop = watchAppLifecycle({ platform: 'web', appState: { addEventListener: jest.fn() } }, handlers());
    expect(() => stop()).not.toThrow();
  });
});
