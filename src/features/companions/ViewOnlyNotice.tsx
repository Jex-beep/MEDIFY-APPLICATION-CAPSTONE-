import { NoticeBox } from '@/components/ui/NoticeBox';

/** The companion view's standing reminder (164 / 182): nothing here can change anything. */
export function ViewOnlyNotice() {
  return <NoticeBox tone="neutral">View only. You can&apos;t add, edit, confirm or skip anything.</NoticeBox>;
}
