import { hexToRgb01, REPORT_COLOURS, SEGMENT_COLOURS } from './record-report-style';

describe('record report style', () => {
  it('hexToRgb01 converts #rrggbb to 0-1 channels', () => {
    expect(hexToRgb01('#000000')).toEqual({ r: 0, g: 0, b: 0 });
    expect(hexToRgb01('#ffFFff')).toEqual({ r: 1, g: 1, b: 1 });
    const c = hexToRgb01('#1D6149');
    expect(c.r).toBeCloseTo(0x1d / 255);
    expect(c.g).toBeCloseTo(0x61 / 255);
    expect(c.b).toBeCloseTo(0x49 / 255);
  });

  it.each(['#fff', '1D6149', 'rgba(0,0,0,1)', '#GG0000'])('rejects %s', (bad) => {
    expect(() => hexToRgb01(bad)).toThrow('Expected a colour as #rrggbb');
  });

  it('every report colour converts', () => {
    [...Object.values(REPORT_COLOURS), ...Object.values(SEGMENT_COLOURS)].forEach((hex) => {
      expect(() => hexToRgb01(hex)).not.toThrow();
    });
  });
});
