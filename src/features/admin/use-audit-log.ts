import { useCallback, useEffect, useRef, useState } from 'react';

import { repositories } from '@/data';
import type { AdminRepository } from '@/data/admin/admin-repository';
import { ADMIN_PAGE_SIZE, type AdminActionKind, type AdminOption, type AuditRow } from '@/data/admin/admin-types';
import type { Clock } from '@/data/repository';
import { auditRangePreset, type AuditPreset } from '@/domain/admin-format';
import { toDayKey } from '@/lib/dates';

import { readMessage } from './use-admin-accounts';

export interface AuditFiltersState {
  preset: AuditPreset;
  adminId: string | null;
  action: AdminActionKind | null;
}

interface Stored {
  key: string;
  rows: AuditRow[];
  admins: AdminOption[];
  total: number;
  error: string | null;
}

/** The audit log (167): a period (this month by default), an administrator, an action; pages of 25. */
export function useAuditLog(repository: AdminRepository = repositories.admin, clock: Clock = repositories.clock) {
  const [filters, setFilters] = useState<AuditFiltersState>({ preset: 'thisMonth', adminId: null, action: null });
  const [stored, setStored] = useState<Stored | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  // The administrator list outlives a filter change, so the picker keeps its options.
  const [admins, setAdmins] = useState<AdminOption[]>([]);
  const latest = useRef(0);
  const range = auditRangePreset(filters.preset, toDayKey(clock.now()));
  const { from, to } = range;
  const key = [from, to, filters.adminId, filters.action].join('|');

  const fetchPage = useCallback(
    (offset: number) =>
      repository.auditLog({ from, to, adminId: filters.adminId, action: filters.action, limit: ADMIN_PAGE_SIZE, offset }),
    [repository, from, to, filters.adminId, filters.action],
  );

  useEffect(() => {
    const request = ++latest.current;
    fetchPage(0)
      .then((page) => {
        if (request !== latest.current) return;
        setAdmins(page.admins);
        setStored({ key, rows: page.rows, admins: page.admins, total: page.total, error: null });
      })
      .catch((e: unknown) => {
        if (request === latest.current) setStored({ key, rows: [], admins: [], total: 0, error: readMessage(e) });
      });
  }, [fetchPage, key]);

  const current = stored && stored.key === key ? stored : null;
  const rows = current?.rows ?? [];

  const showMore = async () => {
    if (!current || isLoadingMore) return;
    const request = ++latest.current;
    setIsLoadingMore(true);
    try {
      const page = await fetchPage(rows.length);
      if (request === latest.current) setStored({ ...current, rows: [...rows, ...page.rows], total: page.total });
    } catch (e) {
      if (request === latest.current) setStored({ ...current, error: readMessage(e) });
    } finally {
      setIsLoadingMore(false);
    }
  };

  return {
    filters,
    setFilters: (change: Partial<AuditFiltersState>) => setFilters((prev) => ({ ...prev, ...change })),
    range,
    rows,
    admins,
    total: current?.total ?? 0,
    error: current?.error ?? null,
    isLoading: current === null || isLoadingMore,
    showMore,
  };
}
