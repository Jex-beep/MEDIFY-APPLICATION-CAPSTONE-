import { addDays, toDayKey } from '@/lib/dates';

import { MOCK_ADMIN_PROFILE } from '../auth/mock-auth-repository';

import type { AdminAccountRow, AdminOption, AuditRow } from './admin-types';

/** Demo data for the `admin` scenario (166 / 167): 8 accounts in every state, 5 audit rows. */

export const MOCK_ADMINS: readonly AdminOption[] = [
  { id: MOCK_ADMIN_PROFILE.id, name: MOCK_ADMIN_PROFILE.displayName },
  { id: 'admin-mara', name: 'Mara Torres' },
];

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** "yyyy-mm-ddTHH:MM" on `day` at the given local time. */
export function localStamp(day: Date, hours: number, minutes: number): string {
  return `${toDayKey(day)}T${pad(hours)}:${pad(minutes)}`;
}

export function mockAccounts(today: Date): AdminAccountRow[] {
  const ago = (days: number) => toDayKey(addDays(today, -days));
  const row = (
    id: string,
    displayName: string,
    phoneMasked: string,
    state: AdminAccountRow['state'],
    registeredDaysAgo: number,
    deletionDueOn: string | null = null,
  ): AdminAccountRow => ({ id, displayName, phoneMasked, state, registeredOn: ago(registeredDaysAgo), deletionDueOn });
  return [
    row('acct-rosa', 'Rosa Dela Cruz', '0917 *** 0134', 'active', 89),
    row('acct-elena', 'Elena Santos', '0918 *** 2210', 'active', 70),
    row('acct-miguel', 'Miguel Reyes', '0920 *** 7781', 'adminDeactivated', 125),
    row('acct-lito', 'Lito Garcia', '0915 *** 4402', 'deletionRequested', 134, toDayKey(addDays(today, 4))),
    row('acct-ana', 'Ana Lim', '0927 *** 9035', 'active', 51),
    row('acct-paolo', 'Paolo Cruz', '0919 *** 3318', 'deactivated', 20),
    row('acct-nina', 'Nina Bautista', '0916 *** 5520', 'active', 3),
    row('acct-ramon', 'Ramon Villanueva', '0905 *** 6047', 'active', 400),
  ];
}

export function mockAudit(today: Date): AuditRow[] {
  const jo = MOCK_ADMINS[0];
  const mara = MOCK_ADMINS[1];
  const at = (days: number, h: number, m: number) => localStamp(addDays(today, -days), h, m);
  return [
    { id: 'audit-5', atLocal: at(0, 9, 42), adminId: jo.id, adminName: jo.name, action: 'deactivate', accountName: 'Miguel Reyes' },
    { id: 'audit-4', atLocal: at(1, 16, 15), adminId: jo.id, adminName: jo.name, action: 'reactivate', accountName: 'Ana Lim' },
    { id: 'audit-3', atLocal: at(3, 10, 3), adminId: mara.id, adminName: mara.name, action: 'deactivate', accountName: 'Ana Lim' },
    { id: 'audit-2', atLocal: at(8, 14, 27), adminId: mara.id, adminName: mara.name, action: 'reactivate', accountName: null },
    { id: 'audit-1', atLocal: at(10, 11, 10), adminId: jo.id, adminName: jo.name, action: 'deactivate', accountName: null },
  ];
}
