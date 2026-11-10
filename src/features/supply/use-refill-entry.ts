import { useRef, useState } from 'react';

import type { SupplyErrorCode, SupplyItem } from '@/data/supply-types';
import type { Result } from '@/data/types';
import { validateSupplyCount } from '@/domain/supply';

export type RecordCountCall = (medicationId: string, count: number) => Promise<Result<SupplyItem, SupplyErrorCode>>;

const UNEXPECTED = 'Something went wrong and the count was not saved. Please try again.';

/**
 * The refill entry (it-5 D10): validated before any call, one call per tap, the number kept
 * on any failure. `onSaved` gets the fresh item, and whether this was the first count.
 */
export function useRefillEntry(
  item: SupplyItem,
  recordCount: RecordCountCall,
  onSaved: (saved: SupplyItem, isFirstCount: boolean) => void,
) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isSaving = useRef(false);

  const change = (text: string) => {
    setValue(text);
    setError(null);
  };

  const save = async () => {
    if (isSaving.current) return;
    const checked = validateSupplyCount(value);
    if ('error' in checked) return setError(checked.error);
    isSaving.current = true;
    setIsBusy(true);
    try {
      const result = await recordCount(item.medicationId, checked.count);
      if (!result.ok) return setError(result.error.message);
      onSaved(result.data, item.state === 'notCounted');
    } catch {
      setError(UNEXPECTED);
    } finally {
      isSaving.current = false;
      setIsBusy(false);
    }
  };

  return { value, change, error, isBusy, save };
}
