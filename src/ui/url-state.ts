'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback } from 'react';

/** Changes the page address without leaving the page; null takes a name out of it. */
export function writeUrl(values: Record<string, string | null>) {
  const url = new URL(window.location.href);
  for (const [name, value] of Object.entries(values)) {
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
  }
  // `null` as the state lets Next's router know the new address too.
  if (url.href !== window.location.href) window.history.replaceState(null, '', url.pathname + url.search + url.hash);
}

/**
 * A tab, view or filter kept in the page address (?tab=History): a refresh, the back button or a
 * shared link opens the same one. Only `allowed` values are read from the address; the first choice
 * (`fallback`) is left out of it. Use inside the signed-in pages, or under <Suspense>.
 */
export function useUrlState<T extends string>(name: string, fallback: T, allowed: readonly T[]): [T, (next: T) => void] {
  const raw = useSearchParams().get(name) as T | null;
  const value = raw !== null && allowed.includes(raw) ? raw : fallback;
  const set = useCallback((next: T) => writeUrl({ [name]: next === fallback ? null : next }), [name, fallback]);
  return [value, set];
}
