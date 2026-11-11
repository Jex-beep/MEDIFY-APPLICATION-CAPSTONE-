import { accountPageFrom, accountRowFrom, auditPageFrom } from './admin-row-mapper';

const account = {
  id: 'a1',
  display_name: 'Rosa Dela Cruz',
  phone_masked: '0917 *** 0134',
  state: 'deletion_requested',
  registered_on: '2026-08-14',
  deletion_due_on: '2026-11-15',
};

const audit = {
  id: 'l1',
  at_local: '2026-10-11T09:42',
  admin_id: 'ad1',
  admin_name: 'Jo Dela Cruz',
  action: 'deactivate_account',
  account_name: null,
};

describe('admin row mapper (it-7 D6)', () => {
  it('maps an account row', () => {
    expect(accountRowFrom(account)).toEqual({
      id: 'a1',
      displayName: 'Rosa Dela Cruz',
      phoneMasked: '0917 *** 0134',
      state: 'deletionRequested',
      registeredOn: '2026-08-14',
      deletionDueOn: '2026-11-15',
    });
    expect(accountRowFrom({ ...account, phone_masked: null, deletion_due_on: null, state: 'admin_deactivated' })).toMatchObject({
      phoneMasked: null,
      deletionDueOn: null,
      state: 'adminDeactivated',
    });
  });

  it('rejects a row that is off, including an unmasked number', () => {
    expect(accountRowFrom(null)).toBeNull();
    expect(accountRowFrom({ ...account, state: 'suspended' })).toBeNull();
    expect(accountRowFrom({ ...account, registered_on: '2026-02-30' })).toBeNull();
    expect(accountRowFrom({ ...account, deletion_due_on: 'soon' })).toBeNull();
    expect(accountRowFrom({ ...account, phone_masked: '09170000134' })).toBeNull();
    expect(accountRowFrom({ ...account, display_name: '' })).toBeNull();
  });

  it('fails the whole page on one bad row', () => {
    expect(accountPageFrom({ total: 2, rows: [account, account] })?.rows).toHaveLength(2);
    expect(accountPageFrom({ total: 2, rows: [account, { ...account, id: 7 }] })).toBeNull();
    expect(accountPageFrom({ total: -1, rows: [] })).toBeNull();
    expect(accountPageFrom({ total: 0 })).toBeNull();
  });

  it('maps an audit page, keeping a deleted account as null', () => {
    expect(auditPageFrom({ total: 1, rows: [audit], admins: [{ id: 'ad1', name: 'Jo Dela Cruz' }] })).toEqual({
      total: 1,
      rows: [
        { id: 'l1', atLocal: '2026-10-11T09:42', adminId: 'ad1', adminName: 'Jo Dela Cruz', action: 'deactivate', accountName: null },
      ],
      admins: [{ id: 'ad1', name: 'Jo Dela Cruz' }],
    });
    expect(auditPageFrom({ total: 1, rows: [{ ...audit, action: 'x' }], admins: [] })).toBeNull();
    expect(auditPageFrom({ total: 1, rows: [{ ...audit, at_local: '11 Oct' }], admins: [] })).toBeNull();
    expect(auditPageFrom({ total: 1, rows: [audit], admins: [{ id: 'ad1' }] })).toBeNull();
    expect(auditPageFrom('x')).toBeNull();
  });
});
