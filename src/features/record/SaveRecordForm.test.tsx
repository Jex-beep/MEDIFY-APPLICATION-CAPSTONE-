import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { AccessibilityInfo } from 'react-native';

import { lastPicker, setPick } from '@/components/ui/test-date-picker';
import { CONTEXT } from '@/domain/test-helpers';
import { toDayKey } from '@/lib/dates';

import type { DownloadRecord, ExportRecord, ExportResult } from './export/export-record';
import { PdfLoadError } from './export/pdf-load-error';
import { SaveRecordForm } from './SaveRecordForm';
import { fakeRecordRepo } from './test-repo';
import { DOWNLOAD_FAILED, PDF_LOAD_FAILED } from './use-export-record';

jest.mock('@expo/ui/community/datetime-picker', () => jest.requireActual('@/components/ui/test-date-picker').pickerMock());
jest.mock('expo-router', () => jest.requireActual('./test-repo').routerMock());
jest.mock('expo-print', () => ({ printToFileAsync: jest.fn(async () => ({ uri: 'file:///cache/Print-1.pdf', numberOfPages: 1 })) }));
jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn(async () => undefined) }));
const mockDeleted: string[] = [];
jest.mock('expo-file-system', () => {
  class File {
    uri: string;
    exists = false;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
    }
    get name() {
      return this.uri.split('/').pop() ?? '';
    }
    delete() {
      mockDeleted.push(this.name);
    }
    async move(target: { uri: string }) {
      this.uri = target.uri;
    }
  }
  const cache = {
    uri: 'file:///cache',
    list: () => [new File('file:///cache', 'Medify-record-1-7-Sep-2026.pdf'), new File('file:///cache', 'Print-0.pdf')],
  };
  return { File, Paths: { cache } };
});

const WEEK = { from: '2026-09-14', to: '2026-09-20' };
const now = () => new Date(2026, 10, 11, 3, 5, 12);
/** CONTEXT is "Rosa"; the summary was made at 2026-09-21T08:15 owner time; the device says :12. */
const FILE = 'Medify-record-Rosa-14-20-Sep-2026-20260921-081512.pdf';

describe('SaveRecordForm (157, 180, D8)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows an inline error for a bad range and makes no export', async () => {
    const repo = fakeRecordRepo();
    // The pickers cannot make a bad range any more (it-19 D7); a bad starting range still can't export.
    await render(<SaveRecordForm context={CONTEXT} repository={repo} initialRange={{ from: '2026-09-21', to: '2026-09-20' }} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Save as PDF' }));
    expect(await screen.findByText('Choose a start date on or before the end date.')).toBeTruthy();
    expect(repo.history).not.toHaveBeenCalled();
    expect(Print.printToFileAsync).not.toHaveBeenCalled();
  });

  it('a "From" after "To" moves "To" with it, and "To" cannot start before "From" (it-19 F7)', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    setPick(() => new Date(2026, 8, 21));
    await render(<SaveRecordForm context={CONTEXT} repository={fakeRecordRepo()} initialRange={WEEK} />);
    await fireEvent.press(screen.getByRole('button', { name: 'From: Monday, 14 September 2026' }));
    await fireEvent.press(screen.getByText('Pick'));
    expect(screen.getByRole('button', { name: 'To: Monday, 21 September 2026' })).toBeTruthy();
    expect(announce).toHaveBeenCalledWith('To moved to Monday, 21 September 2026');
    await fireEvent.press(screen.getByText('Cancel picker'));
    await fireEvent.press(screen.getByRole('button', { name: 'To: Monday, 21 September 2026' }));
    expect(toDayKey(lastPicker().minimumDate!)).toBe('2026-09-21');
  });

  it('makes one PDF for a double tap, then Share or save opens the share sheet once', async () => {
    const repo = fakeRecordRepo();
    await render(<SaveRecordForm context={CONTEXT} repository={repo} initialRange={WEEK} now={now} />);
    expect(await screen.findByText('14 – 20 Sep 2026 · 2 medicines, 22 doses, 86% on time')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Download PDF' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Print' })).toBeNull();
    expect(screen.getByText('2 doses, with the day and time')).toBeTruthy();
    // Hold the first print open, so the second tap lands while it is still running.
    let finish: (value: { uri: string; numberOfPages: number }) => void = () => {};
    (Print.printToFileAsync as jest.Mock).mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const save = screen.getByRole('button', { name: 'Save as PDF' });
    await fireEvent.press(save);
    await fireEvent.press(save);
    await waitFor(() => expect(Print.printToFileAsync).toHaveBeenCalled());
    finish({ uri: 'file:///cache/Print-1.pdf', numberOfPages: 1 });
    expect(await screen.findByText('PDF ready')).toBeTruthy();
    expect(Print.printToFileAsync).toHaveBeenCalledTimes(1);
    const html = (Print.printToFileAsync as jest.Mock).mock.calls[0][0].html as string;
    expect(html).toContain('Adherence summary');
    expect(html).toContain(`<title>${FILE.replace('.pdf', '')}</title>`);
    expect(repo.history).toHaveBeenCalledWith({ kind: 'self' }, expect.objectContaining({ outcome: 'notConfirmed', sort: 'dateAsc', limit: 100 }));
    expect(screen.getByText('Weekly record · PDF')).toBeTruthy();
    // Only the earlier Medify report is cleared from the cache; other files are left alone.
    expect(mockDeleted).toEqual(['Medify-record-1-7-Sep-2026.pdf']);
    await fireEvent.press(screen.getByRole('button', { name: 'Share or save' }));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));
    expect(Sharing.shareAsync).toHaveBeenCalledWith(`file:///cache/${FILE}`, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: 'Save or share your record',
    });
  });

  it('turns an exporter failure into a plain message', async () => {
    const exporter = jest.fn(async () => Promise.reject(new Error('boom')));
    await render(<SaveRecordForm context={CONTEXT} repository={fakeRecordRepo()} initialRange={WEEK} exporter={exporter} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Save as PDF' }));
    expect(await screen.findByText('Medify could not make the PDF. Try again.')).toBeTruthy();
  });
});

describe('SaveRecordForm on the web (extra D-E)', () => {
  const NAME_RE = /^Medify-record-[A-Za-z0-9-]+\.pdf$/;
  const web = (downloader: DownloadRecord, exporter: ExportRecord = jest.fn()) =>
    render(
      <SaveRecordForm context={CONTEXT} repository={fakeRecordRepo()} initialRange={WEEK} platform="web" now={now}
        downloader={downloader} exporter={exporter} />,
    );

  it('Download PDF makes one file for a double tap and says where it went, never "saved"', async () => {
    let finish: (r: ExportResult) => void = () => {};
    const downloader = jest.fn<Promise<ExportResult>, Parameters<DownloadRecord>>(() => new Promise((resolve) => (finish = resolve)));
    const exporter = jest.fn<Promise<ExportResult>, Parameters<ExportRecord>>();
    await web(downloader, exporter);
    expect(screen.getByRole('button', { name: 'Print' })).toBeTruthy();
    const download = screen.getByRole('button', { name: 'Download PDF' });
    await fireEvent.press(download);
    await fireEvent.press(download);
    await waitFor(() => expect(downloader).toHaveBeenCalledTimes(1));
    // While it runs, neither button can start another export.
    expect(screen.getByRole('button', { name: 'Print' }).props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Print' }));
    expect(exporter).not.toHaveBeenCalled();
    const [model, fileName] = downloader.mock.calls[0];
    expect(fileName).toBe(FILE);
    expect(fileName).toMatch(NAME_RE);
    expect(model.documentTitle).toBe(FILE.replace('.pdf', ''));
    finish({ kind: 'downloaded', fileName });
    expect(await screen.findByText(`Downloading ${FILE}. Check your Downloads folder.`)).toBeTruthy();
    expect(screen.queryByText(/saved/i)).toBeNull();
  });

  it('Print opens the print window with the same unique title', async () => {
    const exporter = jest.fn<Promise<ExportResult>, Parameters<ExportRecord>>(async () => ({ kind: 'printed' }));
    await web(jest.fn(), exporter);
    await fireEvent.press(screen.getByRole('button', { name: 'Print' }));
    expect(await screen.findByText('If you chose Save as PDF, the file is in your downloads.')).toBeTruthy();
    const [html, fileName] = exporter.mock.calls[0];
    expect(fileName).toBe(FILE);
    expect(html).toContain(`<title>${FILE.replace('.pdf', '')}</title>`);
  });

  it.each([
    [new PdfLoadError(), PDF_LOAD_FAILED],
    [new Error('boom'), DOWNLOAD_FAILED],
  ])('a failed download (%s) gets a plain message', async (error, message) => {
    await web(jest.fn(async () => Promise.reject(error)));
    await fireEvent.press(screen.getByRole('button', { name: 'Download PDF' }));
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.queryByText(/Downloading/)).toBeNull();
  });
});
