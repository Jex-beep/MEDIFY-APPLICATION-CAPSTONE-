import { useCallback, useEffect, useRef, useState } from 'react';

import { repositories } from '@/data';
import type { AdminRepository } from '@/data/admin/admin-repository';
import { ADMIN_PAGE_SIZE, type AdminAccountRow, type AdminAccountState } from '@/data/admin/admin-types';
import type { Clock } from '@/data/repository';
import { ReadError } from '@/data/supabase/read-error';
import { registeredFromPreset, type RegisteredPreset } from '@/domain/admin-format';
import { toDayKey } from '@/lib/dates';

export const ADMIN_SEARCH_DEBOUNCE_MS = 300;

export interface AccountFiltersState {
  state: AdminAccountState | null;
  registered: RegisteredPreset;
}

interface Stored {
  key: string;
  rows: AdminAccountRow[];
  total: number;
  error: string | null;
}

const UNKNOWN_ERROR = 'Something went wrong on our side. Try again in a moment.';

export function readMessage(error: unknown): string {
  return error instanceof ReadError ? error.message : UNKNOWN_ERROR;
}

/**
 * The account list (166): a debounced name search, the status and registered filters, and pages
 * of 25 that "Show more" appends. Results are stored with the query they answer, so a stale
 * answer is never shown and "loading" is derived rather than set in an effect.
 */
export function useAdminAccounts(repository: AdminRepository = repositories.admin, clock: Clock = repositories.clock) {
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<AccountFiltersState>({ state: null, registered: 'any' });
  const [reloads, setReloads] = useState(0);
  const [stored, setStored] = useState<Stored | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const latest = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchText.trim()), ADMIN_SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchText]);

  const registeredFrom = registeredFromPreset(filters.registered, toDayKey(clock.now()));
  const key = [search, filters.state, registeredFrom, reloads].join('|');
  const fetchPage = useCallback(
    (offset: number) =>
      repository.listAccounts({ search, state: filters.state, registeredFrom, limit: ADMIN_PAGE_SIZE, offset }),
    [repository, search, filters.state, registeredFrom],
  );

  useEffect(() => {
    const request = ++latest.current;
    fetchPage(0)
      .then((page) => {
        if (request === latest.current) setStored({ key, rows: page.rows, total: page.total, error: null });
      })
      .catch((e: unknown) => {
        if (request === latest.current) setStored({ key, rows: [], total: 0, error: readMessage(e) });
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
      if (request === latest.current) {
        setStored({ key, rows: [...rows, ...page.rows], total: page.total, error: null });
      }
    } catch (e) {
      if (request === latest.current) setStored({ ...current, error: readMessage(e) });
    } finally {
      setIsLoadingMore(false);
    }
  };

  return {
    searchText,
    setSearchText,
    filters,
    setFilters: (change: Partial<AccountFiltersState>) => setFilters((prev) => ({ ...prev, ...change })),
    rows,
    total: current?.total ?? 0,
    error: current?.error ?? null,
    isLoading: current === null || isLoadingMore,
    showMore,
    reload: () => setReloads((n) => n + 1),
  };
}
