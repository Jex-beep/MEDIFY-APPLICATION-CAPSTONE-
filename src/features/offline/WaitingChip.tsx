import { SymbolView } from 'expo-symbols';

import { Chip } from '@/components/ui/Chip';
import { OFFLINE_COPY } from '@/domain/offline-copy';
import { palette } from '@/theme';

const ICON_SIZE = 16;

/** "Waiting to sync" on a dose that is only on this phone (it-11 Step 9). Never "saved". */
export function WaitingChip() {
  return (
    <Chip
      label={OFFLINE_COPY.waitingChip}
      tone="late"
      isOutlined
      icon={
        <SymbolView
          name={{ ios: 'icloud.slash', android: 'cloud_off', web: 'cloud_off' }}
          size={ICON_SIZE}
          tintColor={palette.light.lateStrong}
          fallback={null}
        />
      }
    />
  );
}
