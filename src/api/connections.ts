'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAccount } from './account';
import { api } from './client';
import { errorText, unwrap } from './request';
import type { Connection } from './types';

/** Each network and what it still needs. `check()` asks Oyklane or Meta again. */
export function useConnections() {
  const { accountId } = useAccount();
  const [items, setItems] = useState<Connection[] | null>(null);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const load = useCallback(
    async (refresh: boolean) => {
      setError('');
      try {
        const result = await unwrap<{ items: Connection[] }>(
          api.GET('/v1/ad-accounts/{accountId}/connections', {
            params: { path: { accountId }, query: { refresh: refresh ? 'true' : 'false' } },
          }),
        );
        setItems(result.items);
      } catch (caught) {
        setError(errorText(caught));
        setItems((current) => current ?? []);
      }
    },
    [accountId],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const check = async () => {
    setChecking(true);
    await load(true);
    setChecking(false);
  };
  const replace = (updated: Connection) =>
    setItems((current) => (current ?? []).map((c) => (c.networkKey === updated.networkKey ? updated : c)));

  return { items, error, checking, check, replace };
}
