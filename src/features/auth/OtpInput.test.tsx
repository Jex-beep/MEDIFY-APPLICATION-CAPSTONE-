import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { OtpInput, sanitizeOtp } from './OtpInput';

function Harness({ onChange }: { onChange: (v: string) => void }) {
  const [value, setValue] = useState('');
  return (
    <OtpInput
      value={value}
      onChange={(digits) => {
        setValue(digits);
        onChange(digits);
      }}
    />
  );
}

describe('OtpInput (plan D13)', () => {
  it('keeps digits only, at most six', async () => {
    expect(sanitizeOtp('12a3-4 5678')).toBe('123456');
    const onChange = jest.fn();
    await render(<Harness onChange={onChange} />);
    await fireEvent.changeText(screen.getByLabelText('6-digit code'), '9x8 7654321');
    expect(onChange).toHaveBeenLastCalledWith('987654');
  });

  it('has one label for the whole code, and announces an error in it', async () => {
    const { rerender } = await render(<OtpInput value="" onChange={jest.fn()} />);
    expect(screen.getAllByLabelText(/6-digit code/)).toHaveLength(1);
    await rerender(<OtpInput value="12" onChange={jest.fn()} error="Enter the 6-digit code from the SMS." />);
    expect(screen.getByLabelText('6-digit code. Enter the 6-digit code from the SMS.')).toBeTruthy();
    expect(screen.getByText('Enter the 6-digit code from the SMS.')).toBeTruthy();
  });

  it('says a new error as soon as it appears (it-13)', async () => {
    await render(<OtpInput value="12" onChange={jest.fn()} error="That code is not right." />);
    expect(screen.getByText('That code is not right.').props.accessibilityLiveRegion).toBe('polite');
  });
});
