import type { DoseView } from '@/data/types';

/** Callbacks and context every dose card needs. Created once by TodayScreen. */
export interface DoseActions {
  now: Date;
  isWide: boolean;
  pendingId: string | null;
  /** The dose a spoken name opened (it-12, 184): its card is outlined while its prompt is open. */
  highlightedId?: string | null;
  /** Opens the confirm prompt (late variant for not-confirmed doses). */
  onTake(dose: DoseView): void;
  /** Opens the skip prompt. */
  onSkip(dose: DoseView): void;
  /** Withdraws a recent confirmation (one tap, D5.3). */
  onUndo(dose: DoseView): void;
}
