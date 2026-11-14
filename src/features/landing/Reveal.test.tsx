import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { Reveal } from './Reveal';

let mockReduce = false;
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return { __esModule: true, ...actual, default: actual.default, useReducedMotion: () => mockReduce };
});

async function sectionProps() {
  await render(
    <Reveal>
      <Text>Section</Text>
    </Reveal>,
  );
  return screen.getByText('Section').parent?.props ?? {};
}

describe('Reveal (it-8 D10)', () => {
  it('rises in with an animated style, never a layout entering animation', async () => {
    mockReduce = false;
    const props = await sectionProps();
    expect(props.entering).toBeUndefined();
    expect(props.style).toBeDefined();
  });

  it('stays still under reduced motion', async () => {
    mockReduce = true;
    const props = await sectionProps();
    expect(props.entering).toBeUndefined();
    expect(JSON.stringify(props.style ?? null)).not.toContain('translateY');
  });

  it('keeps its children in the page flow', async () => {
    mockReduce = false;
    await render(
      <Reveal>
        <Text>Visible</Text>
      </Reveal>,
    );
    expect(screen.getByText('Visible')).toBeOnTheScreen();
  });
});
