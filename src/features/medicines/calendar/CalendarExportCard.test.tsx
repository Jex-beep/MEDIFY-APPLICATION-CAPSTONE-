import { fireEvent, render, screen } from '@testing-library/react-native';

import { CARD_BODY, CARD_PRIVACY } from '@/domain/calendar-copy';

import { CalendarExportCard } from './CalendarExportCard';
import { CalendarSavedNotice } from './CalendarSavedNotice';

describe('CalendarExportCard (151 / 176)', () => {
  const card = (over: Partial<Parameters<typeof CalendarExportCard>[0]> = {}) => {
    const onSave = jest.fn();
    return { onSave, ui: <CalendarExportCard isWide={false} isBusy={false} isDisabled={false} errorMessage={null} onSave={onSave} {...over} /> };
  };

  it('shows the copy and the privacy line, and saves on press', async () => {
    const { ui, onSave } = card();
    await render(ui);
    expect(screen.getByRole('header', { name: 'Add these times to your calendar' })).toBeTruthy();
    expect(screen.getByText(CARD_BODY)).toBeTruthy();
    expect(screen.getByText(CARD_PRIVACY)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Save my schedule' }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('busy disables the button; an error is an alert', async () => {
    const { ui, onSave } = card({ isBusy: true, errorMessage: 'Medify could not make your calendar file. Try again.' });
    await render(ui);
    const button = screen.getByRole('button', { name: 'Save my schedule' });
    expect(button.props.accessibilityState).toMatchObject({ disabled: true, busy: true });
    await fireEvent.press(button);
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Medify could not make your calendar file. Try again.');
  });
});

describe('CalendarSavedNotice (152 / 176)', () => {
  it('is a polite status with the honest web copy, and Dismiss clears it', async () => {
    const onDismiss = jest.fn();
    await render(<CalendarSavedNotice result={{ kind: 'downloaded', fileName: 'Medify-schedule-Rosa.ics' }} onDismiss={onDismiss} />);
    const status = screen.getByRole('status');
    expect(status.props.accessibilityLiveRegion).toBe('polite');
    expect(screen.getByText('Your schedule is downloading as a calendar file.')).toBeTruthy();
    expect(screen.getByText(/Open Medify-schedule-Rosa\.ics from your Downloads/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Dismiss calendar message' }));
    expect(onDismiss).toHaveBeenCalled();
  });

  it('native: ready, and only a title when sharing is unavailable', async () => {
    const { rerender } = await render(<CalendarSavedNotice result={{ kind: 'shared', fileName: 'a.ics' }} onDismiss={jest.fn()} />);
    expect(screen.getByText('Your calendar file is ready.')).toBeTruthy();
    await rerender(<CalendarSavedNotice result={{ kind: 'shareUnavailable' }} onDismiss={jest.fn()} />);
    expect(screen.getByText('This phone cannot share files from Medify, so no calendar file was saved.')).toBeTruthy();
  });
});
