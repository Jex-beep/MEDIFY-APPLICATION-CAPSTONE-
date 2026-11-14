import { buildReportModel } from '@/domain/record-report';
import { CONTEXT, summary157 } from '@/domain/test-helpers';

let mockLoadFails = false;
const mockRender = jest.fn(async () => new Uint8Array([1, 2, 3]));
jest.mock('../pdf/render-record-pdf', () => {
  if (mockLoadFails) throw new Error('chunk failed to load');
  return { renderRecordPdf: mockRender };
});
jest.mock('@/lib/download-file', () => ({ triggerDownload: jest.fn() }));

const FILE = 'Medify-record-Rosa-14-20-Sep-2026-20260921-081512.pdf';
const model = buildReportModel({
  context: CONTEXT,
  summary: summary157(),
  notConfirmed: [],
  notConfirmedTotal: 0,
  options: { includeNotConfirmed: true, includePeriods: true },
  fileName: FILE,
});

type Modules = {
  web: typeof import('./export-record.web');
  download: typeof import('@/lib/download-file');
  errors: typeof import('./pdf-load-error');
  /** Stands in for the async import, which Jest cannot run: it goes through the jest.mock above. */
  loader: () => Promise<typeof import('../pdf/render-record-pdf')>;
};

/* eslint-disable @typescript-eslint/no-require-imports -- a fresh registry needs require() */
/** A fresh module registry, so the mocked PDF maker is loaded again. */
function load(): Modules {
  jest.resetModules();
  return {
    web: require('./export-record.web'),
    download: require('@/lib/download-file'),
    errors: require('./pdf-load-error'),
    loader: () => Promise.resolve().then(() => require('../pdf/render-record-pdf')),
  };
}
/* eslint-enable @typescript-eslint/no-require-imports */

describe('downloadRecord (web)', () => {
  beforeEach(() => {
    mockLoadFails = false;
    mockRender.mockClear();
  });

  it('makes the PDF and downloads it under the same name', async () => {
    const { web, download, loader } = load();
    await expect(web.downloadRecord(model, FILE, loader)).resolves.toEqual({ kind: 'downloaded', fileName: FILE });
    expect(mockRender).toHaveBeenCalledWith(model);
    expect(download.triggerDownload).toHaveBeenCalledWith(new Uint8Array([1, 2, 3]), FILE);
  });

  it('a PDF maker that cannot load is a PdfLoadError, and nothing is downloaded', async () => {
    mockLoadFails = true;
    const { web, download, errors, loader } = load();
    await expect(web.downloadRecord(model, FILE, loader)).rejects.toBeInstanceOf(errors.PdfLoadError);
    expect(download.triggerDownload).not.toHaveBeenCalled();
  });

  it('a failure while making the PDF is passed on as is', async () => {
    mockRender.mockRejectedValueOnce(new Error('boom'));
    const { web, loader } = load();
    await expect(web.downloadRecord(model, FILE, loader)).rejects.toThrow('boom');
  });
});
