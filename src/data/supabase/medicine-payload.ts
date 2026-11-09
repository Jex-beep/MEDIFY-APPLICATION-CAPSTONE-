import type { MealRelation, MedicineInput, Regimen, TimingSlot } from '../types';

const MEAL_SNAKE: Readonly<Record<MealRelation, string>> = {
  beforeMeal: 'before_meal',
  afterMeal: 'after_meal',
  none: 'none',
};

function slotWithoutId({ timing, mealRelation }: TimingSlot) {
  return mealRelation ? { timing, mealRelation } : { timing };
}

/** The regimen with every client-made id removed; the server makes its own. */
function regimenWithoutIds(regimen: Regimen): unknown {
  switch (regimen.type) {
    case 'daily':
      return { type: 'daily', slots: regimen.slots.map(slotWithoutId) };
    case 'alternateDay':
      return { type: 'alternateDay', startDate: regimen.startDate, slots: regimen.slots.map(slotWithoutId) };
    case 'tapering':
      return {
        type: 'tapering',
        steps: regimen.steps.map(({ dosage, startDate, endDate }) => ({
          dosage: dosage.trim(),
          startDate,
          endDate,
        })),
        slots: regimen.slots.map(slotWithoutId),
      };
    case 'interval':
      return { type: 'interval', intervalHours: regimen.intervalHours, firstDoseTime: regimen.firstDoseTime };
    case 'asNeeded':
      return { type: 'asNeeded' };
  }
}

/** The save_medicine / preview_medicine_change payload for a form input (plan D5). */
export function payloadFromInput(input: MedicineInput, id?: string): Record<string, unknown> {
  return {
    ...(id ? { id } : {}),
    name: input.name.trim(),
    dosage: input.dosage.trim(),
    form: input.form.trim(),
    meal_requirement: MEAL_SNAKE[input.mealRelation],
    priority: input.priority,
    regimen: regimenWithoutIds(input.regimen),
  };
}
