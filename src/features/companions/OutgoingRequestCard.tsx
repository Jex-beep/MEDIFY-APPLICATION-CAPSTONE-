import { StyleSheet } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import type { Pairing } from '@/data/companion-types';
import { formatDayMonth } from '@/lib/dates';
import { maskPhone } from '@/lib/phone';

import { SectionCard } from './SectionCard';

type OutgoingRequestCardProps = {
  request: Pairing;
  onCancel: (request: Pairing) => void;
};

/** "Your request": always the masked number, never a name (C21). */
export function OutgoingRequestCard({ request, onCancel }: OutgoingRequestCardProps) {
  const phone = maskPhone(request.invitedPhone ?? '');
  if (request.status === 'declined') {
    return (
      <SectionCard title="Your request">
        <AppText>{phone} said no to your request.</AppText>
      </SectionCard>
    );
  }
  if (request.status === 'expired') {
    return (
      <SectionCard title="Your request">
        <AppText>Your request to {phone} expired. You can ask again.</AppText>
      </SectionCard>
    );
  }
  return (
    <SectionCard title="Your request">
      <AppText>
        Request sent to {phone} on {formatDayMonth(request.invitedAt)}. They&apos;ll see it the next time they open
        Medify with that number.
      </AppText>
      <Button variant="ghost" label="Cancel request" accessibilityLabel={`Cancel your request to ${phone}`} onPress={() => onCancel(request)} style={styles.cancel} />
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  cancel: { alignSelf: 'flex-start' },
});
