import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { CONTEXT } from '@/domain/test-helpers';

import { SaveRecordForm } from './SaveRecordForm';
import { fakeRecordRepo } from './test-repo';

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

describe('SaveRecordForm (157, 180, D8)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows an inline error for a bad range and makes no export', async () => {
    const repo = fakeRecordRepo();
    await render(<SaveRecordForm context={CONTEXT} repository={repo} initialRange={{ from: '2026-09-21', to: '2026-09-21' }} />);
    await fireEvent.press(screen.getByRole('button', { name: 'To: earlier day' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Save as PDF' }));
    expect(await screen.findByText('Choose a start date on or before the end date.')).toBeTruthy();
    expect(repo.history).not.toHaveBeenCalled();
    expect(Print.printToFileAsync).not.toHaveBeenCalled();
  });

  it('makes one PDF for a double tap, then Share or save opens the share sheet once', async () => {
    const repo = fakeRecordRepo();
    await render(<SaveRecordForm context={CONTEXT} repository={repo} initialRange={WEEK} />);
    expect(await screen.findByText('14 – 20 Sep 2026 · 2 medicines, 22 doses, 86% on time')).toBeTruthy();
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
    expect(repo.history).toHaveBeenCalledWith({ kind: 'self' }, expect.objectContaining({ outcome: 'notConfirmed', sort: 'dateAsc', limit: 100 }));
    expect(screen.getByText('Weekly record · PDF')).toBeTruthy();
    // Only the earlier Medify report is cleared from the cache; other files are left alone.
    expect(mockDeleted).toEqual(['Medify-record-1-7-Sep-2026.pdf']);
    await fireEvent.press(screen.getByRole('button', { name: 'Share or save' }));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalledTimes(1));
    expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///cache/Medify-record-14-20-Sep-2026.pdf', {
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
