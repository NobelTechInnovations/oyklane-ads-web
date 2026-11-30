'use client';

import { useSession } from './session';
import { useEffect, useState } from 'react';
import { api } from './client';
import { unwrap } from './request';

/** The ad account being worked on. Phase 1 has one per organisation. */
export function useAccount() {
  const { memberships } = useSession();
  const membership = memberships[0]!;
  return {
    accountId: membership.adAccountIds[0]!,
    organisationName: membership.organisationName,
    canEdit: membership.role !== 'analyst',
  };
}

/** The account's currency, as its reports show it (null until known). */
export function useCurrency(): string | null {
  const { accountId } = useAccount();
  const [currency, setCurrency] = useState<string | null>(null);
  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    unwrap<{ currency: string | null }>(
      api.GET('/v1/ad-accounts/{accountId}/insights', { params: { path: { accountId }, query: { level: 'campaign', since: today, until: today } } }),
    )
      .then((r) => setCurrency(r.currency))
      .catch(() => undefined);
  }, [accountId]);
  return currency;
}
