import { render, screen } from '@testing-library/react-native';

import { OutcomeBar } from './OutcomeBar';

describe('OutcomeBar', () => {
  it('carries its numbers as text, not colour alone', async () => {
    await render(<OutcomeBar name="Metformin" counts={{ onTime: 13, late: 1, skipped: 0, notConfirmed: 1 }} />);
    expect(screen.getByLabelText('Metformin: 13 taken on time, 1 confirmed late, 1 not confirmed')).toBeTruthy();
    expect(screen.getByRole('image')).toBeTruthy();
  });

  it('labels an empty bar', async () => {
    await render(<OutcomeBar name="Vitamin D" counts={{ onTime: 0, late: 0, skipped: 0, notConfirmed: 0 }} />);
    expect(screen.getByLabelText('Vitamin D: no doses yet')).toBeTruthy();
  });
});
