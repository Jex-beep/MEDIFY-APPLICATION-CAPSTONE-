import { REVOKE_MS, triggerDownload, type DownloadEnv } from './download-file';

interface FakeLink {
  href: string;
  download: string;
  rel: string;
  style: { display: string };
  click: jest.Mock;
  remove: jest.Mock;
}

function fakeEnv(options: { clickThrows?: boolean; noBody?: boolean } = {}) {
  const link: FakeLink = {
    href: '',
    download: '',
    rel: '',
    style: { display: '' },
    click: jest.fn(() => {
      if (options.clickThrows) throw new Error('blocked');
    }),
    remove: jest.fn(),
  };
  const body = { appendChild: jest.fn() };
  const url = { createObjectURL: jest.fn((_: Blob) => 'blob:medify/1'), revokeObjectURL: jest.fn() };
  const env = {
    document: { body: options.noBody ? null : body, createElement: jest.fn(() => link) },
    url,
    setTimeout: (callback: () => void, ms: number) => setTimeout(callback, ms),
  } as unknown as DownloadEnv;
  return { env, link, body, url };
}

const BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);

describe('triggerDownload', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('downloads a PDF blob under the file name through a hidden link, then removes it', () => {
    const { env, link, body, url } = fakeEnv();
    triggerDownload(BYTES, 'Medify-record-Rosa-1.pdf', undefined, env);
    expect(url.createObjectURL).toHaveBeenCalledTimes(1);
    const blob = url.createObjectURL.mock.calls[0][0];
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBe(BYTES.length);
    expect(link).toMatchObject({ href: 'blob:medify/1', download: 'Medify-record-Rosa-1.pdf', rel: 'noopener', style: { display: 'none' } });
    expect(body.appendChild).toHaveBeenCalledWith(link);
    expect(link.click).toHaveBeenCalledTimes(1);
    expect(link.remove).toHaveBeenCalledTimes(1);
  });

  it('frees the blob only after REVOKE_MS', () => {
    const { env, url } = fakeEnv();
    triggerDownload(BYTES, 'a.pdf', undefined, env);
    jest.advanceTimersByTime(REVOKE_MS - 1);
    expect(url.revokeObjectURL).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(url.revokeObjectURL).toHaveBeenCalledWith('blob:medify/1');
  });

  it('when the click fails, frees the blob at once and passes the error on', () => {
    const { env, link, url } = fakeEnv({ clickThrows: true });
    expect(() => triggerDownload(BYTES, 'a.pdf', undefined, env)).toThrow('blocked');
    expect(url.revokeObjectURL).toHaveBeenCalledTimes(1);
    expect(link.remove).toHaveBeenCalledTimes(1);
    jest.runAllTimers();
    expect(url.revokeObjectURL).toHaveBeenCalledTimes(1);
  });

  it('downloads calendar text with its own type', () => {
    const { env, link, url } = fakeEnv();
    triggerDownload('BEGIN:VCALENDAR\r\n', 'Medify-schedule-1.ics', 'text/calendar;charset=utf-8', env);
    const blob = url.createObjectURL.mock.calls[0][0];
    expect(blob.type).toBe('text/calendar;charset=utf-8');
    expect(blob.size).toBe(17);
    expect(link.download).toBe('Medify-schedule-1.ics');
  });

  it('fails without a page body', () => {
    const { env, url } = fakeEnv({ noBody: true });
    expect(() => triggerDownload(BYTES, 'a.pdf', undefined, env)).toThrow('No page to download from');
    expect(url.createObjectURL).not.toHaveBeenCalled();
  });

  describe('without an env: uses the page it runs in', () => {
    const globals = globalThis as unknown as { document?: unknown };
    const original = globals.document;
    afterEach(() => {
      globals.document = original;
      jest.restoreAllMocks();
    });

    it('fails when there is no page (the phone)', () => {
      globals.document = undefined;
      expect(() => triggerDownload(BYTES, 'a.pdf')).toThrow('No page to download from');
    });

    it('downloads through the page document and frees the blob after REVOKE_MS', () => {
      const { env, link, body } = fakeEnv();
      globals.document = env.document;
      const create = jest.spyOn(URL, 'createObjectURL').mockReturnValue('blob:medify/2');
      const revoke = jest.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
      triggerDownload(BYTES, 'a.pdf');
      expect(create).toHaveBeenCalledTimes(1);
      expect(body.appendChild).toHaveBeenCalledWith(link);
      expect(link.click).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(REVOKE_MS);
      expect(revoke).toHaveBeenCalledWith('blob:medify/2');
    });
  });
});
