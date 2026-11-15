import { matchSpokenMedicine, spokenWords } from './voice-match';

const MET = { id: 'met', name: 'Metformin' };
const AML = { id: 'aml', name: 'Amlodipine' };
const MEDS = [MET, AML];

describe('spoken medicine match (it-12 D10, FR-45)', () => {
  it('matches a medicine whose whole name was heard', () => {
    expect(matchSpokenMedicine(['metformin'], MEDS)).toEqual({ kind: 'match', medicationId: 'met', name: 'Metformin' });
    expect(matchSpokenMedicine(['I took my Amlodipine.'], MEDS)).toEqual({
      kind: 'match',
      medicationId: 'aml',
      name: 'Amlodipine',
    });
  });

  it('ignores case, accents and punctuation', () => {
    expect(spokenWords('  Co-Amoxiclav, 625 mg! ')).toEqual(['co', 'amoxiclav', '625', 'mg']);
    expect(matchSpokenMedicine(['METFORMIN?'], MEDS).kind).toBe('match');
    expect(matchSpokenMedicine(['metformín'], MEDS).kind).toBe('match');
  });

  it('never matches a name that only sounds or looks close', () => {
    expect(matchSpokenMedicine(['met forming'], MEDS)).toEqual({ kind: 'none' });
    expect(matchSpokenMedicine(['metformi'], MEDS)).toEqual({ kind: 'none' });
    expect(matchSpokenMedicine(['amlodipin'], MEDS)).toEqual({ kind: 'none' });
    expect(matchSpokenMedicine(['metoprolol'], MEDS)).toEqual({ kind: 'none' });
  });

  it('never matches part of a longer word', () => {
    expect(matchSpokenMedicine(['metformins'], MEDS)).toEqual({ kind: 'none' });
    expect(matchSpokenMedicine(['ironing board'], [{ id: 'fe', name: 'Iron' }])).toEqual({ kind: 'none' });
  });

  it('hears nothing in silence or small talk', () => {
    expect(matchSpokenMedicine([], MEDS)).toEqual({ kind: 'none' });
    expect(matchSpokenMedicine(['', '   '], MEDS)).toEqual({ kind: 'none' });
    expect(matchSpokenMedicine(['I took it'], MEDS)).toEqual({ kind: 'none' });
    expect(matchSpokenMedicine(['metformin'], [])).toEqual({ kind: 'none' });
  });

  it('two medicines in one phrase are ambiguous', () => {
    expect(matchSpokenMedicine(['metformin and amlodipine'], MEDS)).toEqual({
      kind: 'ambiguous',
      names: ['Amlodipine', 'Metformin'],
    });
  });

  it('two readings that name different medicines are ambiguous', () => {
    expect(matchSpokenMedicine(['metformin', 'amlodipine'], MEDS).kind).toBe('ambiguous');
  });

  it('two readings that name the same medicine match it', () => {
    expect(matchSpokenMedicine(['metformin', 'my metformin', 'met for men'], MEDS).kind).toBe('match');
  });

  it('only the first five readings are considered', () => {
    expect(matchSpokenMedicine(['a', 'b', 'c', 'd', 'e', 'metformin'], MEDS)).toEqual({ kind: 'none' });
  });

  it('matches names of several words, however the words were split', () => {
    const meds = [
      { id: 'b12', name: 'Vitamin B12' },
      { id: 'coa', name: 'Co-amoxiclav' },
    ];
    expect(matchSpokenMedicine(['vitamin b 12'], meds)).toMatchObject({ kind: 'match', medicationId: 'b12' });
    expect(matchSpokenMedicine(['vitamin b12 please'], meds)).toMatchObject({ kind: 'match', medicationId: 'b12' });
    expect(matchSpokenMedicine(['coamoxiclav'], meds)).toMatchObject({ kind: 'match', medicationId: 'coa' });
    expect(matchSpokenMedicine(['co amoxiclav'], meds)).toMatchObject({ kind: 'match', medicationId: 'coa' });
    expect(matchSpokenMedicine(['vitamin b'], meds)).toEqual({ kind: 'none' });
  });

  describe('one name inside another', () => {
    const meds = [MET, { id: 'xr', name: 'Metformin XR' }];

    it('the longer name, heard in full, wins', () => {
      expect(matchSpokenMedicine(['metformin xr'], meds)).toEqual({
        kind: 'match',
        medicationId: 'xr',
        name: 'Metformin XR',
      });
    });

    it('the shorter name alone could mean either, so it is ambiguous', () => {
      expect(matchSpokenMedicine(['metformin'], meds)).toEqual({
        kind: 'ambiguous',
        names: ['Metformin', 'Metformin XR'],
      });
    });
  });

  it('two medicines with the same name are ambiguous, named once', () => {
    const meds = [MET, { id: 'met-850', name: 'metformin' }, { id: 'met-1000', name: 'Metformin' }];
    expect(matchSpokenMedicine(['metformin'], meds)).toEqual({ kind: 'ambiguous', names: ['metformin', 'Metformin'] });
  });

  it('a name too short to hear safely is never matched', () => {
    expect(matchSpokenMedicine(['i took a b'], [{ id: 'b', name: 'B' }, { id: 'ab', name: 'A-B' }])).toEqual({
      kind: 'none',
    });
    expect(matchSpokenMedicine(['...'], [{ id: 'x', name: '...' }])).toEqual({ kind: 'none' });
  });
});
