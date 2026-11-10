import { ScrollView, StyleSheet, useWindowDimensions } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Dialog } from '@/components/ui/Dialog';
import type { RecordContext } from '@/data/record-types';
import type { RecordRepository } from '@/data/repository';
import type { DayRange } from '@/domain/record-range';

import { SaveRecordForm } from './SaveRecordForm';

type SaveRecordDialogProps = {
  isVisible: boolean;
  onClose: () => void;
  context: RecordContext;
  repository: RecordRepository;
  initialRange: DayRange;
};

/** Of the window height, the most the form may take before it scrolls. */
const MAX_SHARE = 0.6;

/** Mobile (180): "Save this record" opens the same form in a dialog. */
export function SaveRecordDialog({ isVisible, onClose, context, repository, initialRange }: SaveRecordDialogProps) {
  const { height } = useWindowDimensions();
  return (
    <Dialog isVisible={isVisible} onClose={onClose} title="Save this record" actions={null}>
      <AppText tone="textMuted" style={styles.center}>
        Choose the dates to include.
      </AppText>
      <ScrollView style={[styles.scroll, { maxHeight: height * MAX_SHARE }]}>
        <SaveRecordForm
          context={context}
          repository={repository}
          initialRange={initialRange}
          onCancel={onClose}
          onDone={onClose}
        />
      </ScrollView>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  scroll: { alignSelf: 'stretch' },
});
