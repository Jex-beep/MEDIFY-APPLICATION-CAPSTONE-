import { fireEvent, render, screen } from '@testing-library/react-native';

import { downloadingText, SaveRecordActions, WEB_AFTER, WEB_HINT } from './SaveRecordActions';

type Props = Parameters<typeof SaveRecordActions>[0];

const props = (over: Partial<Props> = {}): Props => ({
  isWeb: true,
  isBusy: false,
  busyMode: null,
  onDownload: jest.fn(),
  onPrint: jest.fn(),
  onSave: jest.fn(),
  result: null,
  ...over,
});

const disabled = (name: string) => screen.getByRole('button', { name }).props.accessibilityState?.disabled;

describe('SaveRecordActions', () => {
  it('web: Download PDF first, Print second, with the hint', async () => {
    const p = props({ onCancel: jest.fn() });
    await render(<SaveRecordActions {...p} />);
    const labels = screen.getAllByRole('button').map((b) => b.props.accessibilityLabel);
    expect(labels).toEqual(['Download PDF', 'Print', 'Cancel']);
    expect(screen.getByText(WEB_HINT)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save as PDF' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Download PDF' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Print' }));
    expect(p.onDownload).toHaveBeenCalledTimes(1);
    expect(p.onPrint).toHaveBeenCalledTimes(1);
  });

  it.each(['download', 'export'] as const)('web: both buttons are blocked while %s runs', async (mode) => {
    await render(<SaveRecordActions {...props({ isBusy: true, busyMode: mode })} />);
    expect(disabled('Download PDF')).toBe(true);
    expect(disabled('Print')).toBe(true);
    const busy = screen.getByRole('button', { name: mode === 'download' ? 'Download PDF' : 'Print' });
    expect(busy.props.accessibilityState).toMatchObject({ busy: true });
  });

  it('web: after a download, a polite notice names the file and never says saved', async () => {
    const fileName = 'Medify-record-Rosa-14-20-Sep-2026-20260921-081512.pdf';
    await render(<SaveRecordActions {...props({ result: { kind: 'downloaded', fileName } })} />);
    const notice = screen.getByText(downloadingText(fileName));
    expect(notice).toBeTruthy();
    expect(downloadingText(fileName)).toBe(`Downloading ${fileName}. Check your Downloads folder.`);
    expect(screen.queryByText(/saved/i)).toBeNull();
    let node = notice.parent;
    while (node && node.props.accessibilityLiveRegion === undefined) node = node.parent;
    expect(node?.props.accessibilityLiveRegion).toBe('polite');
  });

  it('web: after printing, where the file goes if they saved it', async () => {
    await render(<SaveRecordActions {...props({ result: { kind: 'printed' } })} />);
    expect(screen.getByText(WEB_AFTER)).toBeTruthy();
  });

  it('native: only Save as PDF and Cancel', async () => {
    const p = props({ isWeb: false, onCancel: jest.fn() });
    await render(<SaveRecordActions {...p} />);
    expect(screen.getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Save as PDF', 'Cancel']);
    expect(screen.queryByText(WEB_HINT)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Save as PDF' }));
    expect(p.onSave).toHaveBeenCalledTimes(1);
  });
});
