import type { MedicineInput } from '../types';

import { SupabaseMedicineRepository } from './supabase-medicine-repository';
import { dbError, fakeHub, fakeMedicineGateway, iso, MED_ID, medicineRow, networkError, ok } from './test-helpers';

const clock = { now: () => new Date(2026, 8, 16, 10) };
const input: MedicineInput = {
  name: 'Metformin',
  dosage: '500 mg',
  form: 'tablet',
  mealRelation: 'beforeMeal',
  priority: 'high',
  regimen: { type: 'daily', slots: [{ id: 'x', timing: { kind: 'fixed', time: '08:00' } }] },
};

function repoWith(overrides = {}) {
  const gateway = fakeMedicineGateway(overrides);
  const hub = fakeHub();
  return { gateway, hub, repo: new SupabaseMedicineRepository(gateway, hub, clock) };
}

describe('SupabaseMedicineRepository (plan D10)', () => {
  it('create with invalid input is VALIDATION, with no gateway call', async () => {
    const { gateway, repo } = repoWith();
    const result = await repo.create({ ...input, name: ' ' });
    expect(result).toEqual({ ok: false, error: { code: 'VALIDATION', message: 'Enter the medicine name, as written on the label.' } });
    expect(gateway.saveMedicine).not.toHaveBeenCalled();
  });

  it('create returns the outcome from the RPC and the saved medicine, and emits', async () => {
    const { gateway, hub, repo } = repoWith();
    const result = await repo.create(input);
    expect(gateway.saveMedicine).toHaveBeenCalledWith(expect.not.objectContaining({ id: expect.anything() }));
    expect(result.ok && result.data.medicine.id).toBe(MED_ID);
    expect(result.ok && result.data.changesStartTomorrow).toBe(false);
    expect(result.ok && result.data.nextDoseAt?.toISOString()).toBe(iso(20));
    expect(hub.emit).toHaveBeenCalled();
  });

  it('update passes the id and reports changesStartTomorrow', async () => {
    const { gateway, repo } = repoWith({
      saveMedicine: jest.fn(async () => ok({ medication_id: MED_ID, changes_start_tomorrow: true, next_dose_at: null })),
    });
    const result = await repo.update(MED_ID, input);
    expect(gateway.saveMedicine).toHaveBeenCalledWith(expect.objectContaining({ id: MED_ID }));
    expect(result.ok && result.data.changesStartTomorrow).toBe(true);
    expect(result.ok && result.data.nextDoseAt).toBeNull();
    expect(await repo.update('med-1', input)).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
  });

  it('maps save errors', async () => {
    const invalid = await repoWith({ saveMedicine: jest.fn(async () => dbError('MDV01')) }).repo.create(input);
    expect(!invalid.ok && invalid.error.code).toBe('VALIDATION');
  });

  it('a saved medicine that cannot be read back is still a success, never "try again"', async () => {
    const { hub, repo } = repoWith({ getMedicine: jest.fn(async () => networkError) });
    const result = await repo.create(input);
    expect(result.ok).toBe(true);
    expect(result.ok && result.data.medicine).toMatchObject({ id: MED_ID, name: 'Metformin', stoppedAt: null });
    expect(result.ok && result.data.nextDoseAt?.toISOString()).toBe(iso(20));
    expect(hub.emit).toHaveBeenCalled();
    const unmapped = await repoWith({ getMedicine: jest.fn(async () => ok({ broken: true })) }).repo.update(MED_ID, input);
    expect(unmapped.ok && unmapped.data.medicine.id).toBe(MED_ID);
  });

  it('an unreadable save answer says it was saved, without inviting a retry', async () => {
    const result = await repoWith({ saveMedicine: jest.fn(async () => ok(null)) }).repo.create(input);
    expect(!result.ok && result.error.code).toBe('SAVED_NOT_REFRESHED');
    expect(!result.ok && result.error.message).toBe(
      'Your medicine was saved, but we could not refresh the list. Go back to your list to see it.',
    );
    expect(!result.ok && result.error.message).not.toMatch(/try again/i);
  });

  it('a stop or start that cannot be read back says the change was saved', async () => {
    const getMedicine = jest.fn(async () => networkError);
    const { repo } = repoWith({ getMedicine });
    for (const result of [await repo.stop(MED_ID), await repo.start(MED_ID)]) {
      expect(!result.ok && result.error.code).toBe('SAVED_NOT_REFRESHED');
      expect(!result.ok && result.error.message).toBe(
        'Your change was saved, but we could not refresh your list. Go back to your list to see it.',
      );
      expect(!result.ok && result.error.message).not.toMatch(/try again|removed/i);
    }
  });

  it('stop and start map MDS03 / MDS04 with the medicine name', async () => {
    const stopped = await repoWith({ stop: jest.fn(async () => dbError('MDS03')) }).repo.stop(MED_ID);
    expect(stopped).toEqual({ ok: false, error: { code: 'ALREADY_STOPPED', message: 'Metformin is already stopped.' } });
    const started = await repoWith({ start: jest.fn(async () => dbError('MDS04')) }).repo.start(MED_ID);
    expect(started).toEqual({ ok: false, error: { code: 'NOT_STOPPED', message: 'Metformin is already on your schedule.' } });
    const { hub, repo } = repoWith();
    expect((await repo.stop(MED_ID)).ok).toBe(true);
    expect((await repo.start(MED_ID)).ok).toBe(true);
    expect(hub.emit).toHaveBeenCalledTimes(2);
    expect(await repo.stop('nope')).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
  });

  it('lists active by name, then stopped', async () => {
    const rows = [
      medicineRow({ id: 'b', name: 'Prednisone', stopped_at: iso(8) }),
      medicineRow({ id: 'c', name: 'metformin' }),
      medicineRow({ id: 'a', name: 'Amlodipine' }),
    ];
    const { repo } = repoWith({ listMedicines: jest.fn(async () => ok(rows)) });
    expect((await repo.list()).map((m) => m.name)).toEqual(['Amlodipine', 'metformin', 'Prednisone']);
  });

  it('throws on a failed or invalid list', async () => {
    await expect(repoWith({ listMedicines: jest.fn(async () => networkError) }).repo.list()).rejects.toThrow(/could not reach Medify/);
    await expect(repoWith({ listMedicines: jest.fn(async () => ok([{}])) }).repo.list()).rejects.toThrow();
    await expect(repoWith({ listMedicines: jest.fn(async () => ok(null)) }).repo.list()).rejects.toThrow();
  });

  it('get: non-uuid is null without a call; missing is null', async () => {
    const { gateway, repo } = repoWith({ getMedicine: jest.fn(async () => ok(null)) });
    expect(await repo.get('med-1')).toBeNull();
    expect(gateway.getMedicine).not.toHaveBeenCalled();
    expect(await repo.get(MED_ID)).toBeNull();
  });

  it('previewUpdate asks the server, falling back only on a network error', async () => {
    expect(await repoWith().repo.previewUpdate(MED_ID, input)).toEqual({ changesStartTomorrow: true });
    expect(await repoWith({ previewChange: jest.fn(async () => networkError) }).repo.previewUpdate(MED_ID, input)).toEqual({
      changesStartTomorrow: false,
    });
    await expect(repoWith({ previewChange: jest.fn(async () => dbError('MDO01')) }).repo.previewUpdate(MED_ID, input)).rejects.toThrow();
    expect(await repoWith().repo.previewUpdate('x', input)).toEqual({ changesStartTomorrow: false });
  });

  it('subscribe delegates to the hub', () => {
    const { hub, repo } = repoWith();
    const listener = jest.fn();
    repo.subscribe(listener);
    expect(hub.listen).toHaveBeenCalledWith(listener);
  });
});
