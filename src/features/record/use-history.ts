import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { HistoryOutcome, HistoryRow, HistorySort, RecordScope } from '@/data/record-types';
import type { RecordRepository } from '@/data/repository';
import { monthOf, previousMonth, previousWeek, weekOf, type DayRange } from '@/domain/record-range';

import { failedState } from './use-record-read';

export const PAGE_SIZE = 25;
const MAX_PAGE = 100;
export const SEARCH_DEBOUNCE_MS = 300;

export type DatePreset = 'thisWeek' | 'lastWeek' | 'thisMonth' | 'lastMonth' | 'last3Months' | 'custom';

export interface HistoryFilterValues {
  medicationId: string | null;
  outcome: HistoryOutcome | null;
  preset: DatePreset;
  custom: DayRange;
  sort: HistorySort;
}

export function defaultFilters(today: string): HistoryFilterValues {
  return { medicationId: null, outcome: null, preset: 'thisMonth', custom: { from: today, to: today }, sort: 'dateDesc' };
}

/** The dates a preset covers, from the owner's today. */
export function presetRange(preset: DatePreset, today: string, custom: DayRange): DayRange {
  switch (preset) {
    case 'thisWeek':
      return weekOf(today);
    case 'lastWeek':
      return previousWeek(weekOf(today));
    case 'thisMonth':
      return monthOf(today);
    case 'lastMonth':
      return previousMonth(monthOf(today));
    case 'last3Months':
      return { from: previousMonth(previousMonth(monthOf(today))).from, to: today };
    case 'custom':
      return custom;
  }
}

export type HistoryStatus = 'loading' | 'ready' | 'error' | 'accessLost';

interface Loaded {
  status: HistoryStatus;
  rows: readonly HistoryRow[];
  total: number;
  message: string | null;
}

const LOADING: Loaded = { status: 'loading', rows: [], total: 0, message: null };

/** Loaded rows, kept with the query they answer: a new query shows loading until its own answer. */
type Stored = Loaded & { key: string };

/**
 * Dose history (158): filters, a debounced search, and pages of 25 that "Show more" appends.
 * Reloads what is shown on every dose change and on focus.
 */
export function useHistory(scope: RecordScope, today: string, repo: RecordRepository) {
  const [filters, setFilters] = useState<HistoryFilterValues>(() => defaultFilters(today));
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [stored, setStored] = useState<Stored | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const latest = useRef(0);
  const range = presetRange(filters.preset, today, filters.custom);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchText.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchText]);

  // Primitive dependencies, so a new scope or range object with the same values loads nothing.
  const pairingId = scope.kind === 'companion' ? scope.pairingId : null;
  const { from, to } = range;
  const { medicationId, outcome, sort } = filters;
  const query = useCallback(
    (offset: number, limit: number) =>
      repo.history(pairingId === null ? { kind: 'self' } : { kind: 'companion', pairingId }, {
        from,
        to,
        medicationId: medicationId ?? undefined,
        outcome: outcome ?? undefined,
        search: search === '' ? undefined : search,
        sort,
        offset,
        limit,
      }),
    [repo, pairingId, from, to, medicationId, outcome, sort, search],
  );
  const key = [pairingId, from, to, medicationId, outcome, sort, search].join('|');
  const loaded: Loaded = stored && stored.key === key ? stored : LOADING;
  // How many rows are on screen, so a live reload keeps "Show more" pages.
  const shown = useRef({ key, count: 0 });

  const reload = useCallback(async () => {
    const request = ++latest.current;
    const count = shown.current.key === key ? shown.current.count : 0;
    const limit = Math.min(MAX_PAGE, Math.max(PAGE_SIZE, count));
    try {
      const page = await query(0, limit);
      if (request !== latest.current) return;
      shown.current = { key, count: page.rows.length };
      setStored({ key, status: 'ready', rows: page.rows, total: page.total, message: null });
    } catch (error) {
      if (request !== latest.current) return;
      const failed = failedState(error);
      const status: HistoryStatus = failed.status === 'accessLost' ? 'accessLost' : 'error';
      const message = 'message' in failed ? failed.message : null;
      setStored((prev) => ({ ...(prev && prev.key === key ? prev : LOADING), key, status, message }));
    }
  }, [query, key]);

  useEffect(() => {
    void reload();
    const unsubscribe = repo.subscribe(() => void reload());
    return () => {
      latest.current += 1;
      unsubscribe();
    };
  }, [repo, reload]);

  // On a return to the screen only: the callback must not change with the query, or a new
  // query would load twice. The first focus comes with the mount, which has already loaded.
  const reloadRef = useRef(reload);
  useEffect(() => {
    reloadRef.current = reload;
  });
  const hasFocused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (hasFocused.current) void reloadRef.current();
      hasFocused.current = true;
    }, []),
  );

  const showMore = async () => {
    if (isLoadingMore || loaded.rows.length >= loaded.total) return;
    const request = latest.current;
    setIsLoadingMore(true);
    try {
      const page = await query(loaded.rows.length, PAGE_SIZE);
      if (request !== latest.current) return;
      const rows = [...loaded.rows, ...page.rows];
      shown.current = { key, count: rows.length };
      setStored({ key, status: 'ready', rows, total: page.total, message: null });
    } catch (error) {
      const failed = failedState(error);
      const message = 'message' in failed ? failed.message : null;
      if (request === latest.current) setStored((prev) => (prev ? { ...prev, message } : prev));
    } finally {
      setIsLoadingMore(false);
    }
  };

  const hasFilters =
    filters.medicationId !== null || filters.outcome !== null || filters.preset !== 'thisMonth' || search !== '';

  return {
    filters,
    setFilters: (change: Partial<HistoryFilterValues>) => setFilters((f) => ({ ...f, ...change })),
    searchText,
    setSearchText,
    range,
    loaded,
    isLoadingMore,
    hasFilters,
    showMore: () => void showMore(),
    retry: () => void reload(),
    clearFilters: () => {
      setFilters((f) => ({ ...defaultFilters(today), sort: f.sort }));
      setSearchText('');
      setSearch('');
    },
  };
}
