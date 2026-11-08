import { useEffect, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { summaryMessage } from '@/domain/medicine-validation';
import { useLayout } from '@/hooks/use-layout';
import { elevation, palette, radii, spacing } from '@/theme';

import { FormBackdrop } from './FormBackdrop';
import { FormFooter } from './FormFooter';
import { LeaveFormDialog } from './LeaveFormDialog';
import { StepDetails } from './StepDetails';
import { StepPriority } from './StepPriority';
import { StepSchedule } from './StepSchedule';
import { StepTransition } from './StepTransition';
import { leaveForm, useMedicineForm, type FormMode, type UseMedicineFormResult } from './use-medicine-form';

const SUBTITLES = ['What you take', 'When you take it', 'If you miss it'] as const;
const CARD_MAX_WIDTH = 520;
const NOT_FOUND = 'We could not find this medicine. It may have been removed.';
const LOAD_ERROR = 'We could not load this medicine. Check your connection and try again.';

function FormBody({ form, title }: { form: UseMedicineFormResult; title: string }) {
  const { state, dispatch } = form;
  const stepProps = {
    draft: state.draft,
    errors: state.errors,
    dispatch,
    fieldRef: form.fieldRef,
    today: form.today,
  };
  const hasErrors = Object.keys(state.errors).length > 0;
  return (
    <>
      <StepTransition key={state.step} direction={state.direction === 'forward' ? 'forward' : 'back'}>
        {state.step === 1 && <StepDetails {...stepProps} ctx={form.ctx} />}
        {state.step === 2 && <StepSchedule {...stepProps} />}
        {state.step === 3 && (
          <StepPriority
            {...stepProps}
            changesStartTomorrow={form.changesStartTomorrow}
            medicineName={form.original?.name ?? title}
          />
        )}
      </StepTransition>
      <FormFooter
        step={state.step}
        isEdit={form.original !== null}
        isBusy={form.isBusy}
        summary={hasErrors ? summaryMessage(state.errors) : null}
        submitError={form.submitError ?? form.listError}
        onBack={() => dispatch({ type: 'back' })}
        onNext={form.next}
        onSave={form.submit}
      />
    </>
  );
}

function FormProblem({ message }: { message: string }) {
  return (
    <View style={styles.problem}>
      <AppText variant="bodyStrong" tone="alertStrong" role="alert">
        {message}
      </AppText>
      <Button label="Back to your medicines" onPress={() => leaveForm()} />
    </View>
  );
}

/** The 3-step add / edit form (D8, D12): a centred card over the list on wide screens. */
export function MedicineFormScreen({ mode }: { mode: FormMode }) {
  const form = useMedicineForm(mode);
  const { isWide } = useLayout();
  const [isLeaving, setIsLeaving] = useState(false);
  const isDirty = form.state.isDirty;
  const title = form.original ? `Edit ${form.original.name}` : 'Add a medicine';

  const requestLeave = () => {
    if (isDirty) setIsLeaving(true);
    else leaveForm();
  };

  // Android back and (web) Escape ask before dropping unsaved changes.
  useEffect(() => {
    const onBack = () => {
      if (!isDirty) return false;
      setIsLeaving(true);
      return true;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', onBack);
    if (Platform.OS !== 'web' || typeof document === 'undefined') return () => sub.remove();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (isLeaving) setIsLeaving(false);
      else if (isDirty) setIsLeaving(true);
      else leaveForm();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      sub.remove();
      document.removeEventListener('keydown', onKey);
    };
  }, [isDirty, isLeaving]);

  const header = (
    <View style={styles.header}>
      <View style={styles.headerText}>
        <AppText variant="title" accessibilityRole="header">
          {title}
        </AppText>
        <AppText
          variant="bodyStrong"
          tone="textMuted"
          accessibilityLabel={`Step ${form.state.step} of 3. ${SUBTITLES[form.state.step - 1]}`}>
          {SUBTITLES[form.state.step - 1]}
        </AppText>
      </View>
      <Button variant="ghost" label="Cancel" onPress={requestLeave} isDisabled={form.isBusy} />
    </View>
  );

  const content = (() => {
    if (form.status === 'loading') {
      return <AppText tone="textMuted">Loading this medicine…</AppText>;
    }
    if (form.status === 'notFound') return <FormProblem message={NOT_FOUND} />;
    if (form.status === 'error') return <FormProblem message={LOAD_ERROR} />;
    return <FormBody form={form} title={title} />;
  })();

  const scroll = (
    <ScrollView
      style={isWide ? styles.scrollInCard : styles.scroll}
      contentContainerStyle={isWide ? styles.cardContent : styles.pageContent}
      keyboardShouldPersistTaps="handled">
      {header}
      {content}
    </ScrollView>
  );

  return (
    <View style={styles.root}>
      {isWide && <FormBackdrop />}
      <KeyboardAvoidingView behavior="padding" style={[styles.fill, isWide && styles.center]}>
        {isWide ? (
          <View style={styles.card} role="dialog" aria-modal aria-label={title} accessibilityViewIsModal>
            {scroll}
          </View>
        ) : (
          scroll
        )}
      </KeyboardAvoidingView>
      {isLeaving && (
        <LeaveFormDialog
          onStay={() => setIsLeaving(false)}
          onLeave={() => {
            setIsLeaving(false);
            leaveForm();
          }}
        />
      )}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: c.background },
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  scroll: { flex: 1 },
  // Sizes to its content inside the card, and scrolls once the card reaches the screen height.
  scrollInCard: { flexGrow: 0, flexShrink: 1 },
  card: {
    width: '100%',
    maxWidth: CARD_MAX_WIDTH,
    maxHeight: '100%',
    flexShrink: 1,
    borderRadius: radii.lg,
    backgroundColor: c.surface,
    boxShadow: elevation.raised,
    overflow: 'hidden',
  },
  cardContent: { padding: spacing.xl, gap: spacing.xl },
  pageContent: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xxxl,
    gap: spacing.xl,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  headerText: { flex: 1, gap: spacing.xs },
  problem: { gap: spacing.lg, alignItems: 'flex-start' },
});
