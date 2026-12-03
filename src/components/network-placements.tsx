'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAccount, useCurrency } from '@/api/account';
import { api } from '@/api/client';
import { count, money } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import { Banner, Button, DataTable } from '@/ui';

interface Placement {
  publisherId: string;
  placementKey: string;
  name: string;
  impressions: number;
  viewable: number;
  /** Different people who saw the ads there. */
  reach?: number;
  clicks: number;
  invalidClicks: number;
  spend: string;
  conversions: number;
  conversionValue: string;
  excluded: boolean;
}

const share = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—');

/**
 * Every Oyklane store and website the ads showed on, with what each cost and brought. Unlike
 * Meta's and Google's partner networks, every place is named, and the seller can stop any of them.
 */
export function NetworkPlacements(props: { days: number }) {
  const { accountId, canEdit } = useAccount();
  const currency = useCurrency();
  const [rows, setRows] = useState<Placement[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const load = useCallback(() => {
    unwrap<{ items: Placement[] }>(
      api.GET('/v1/ad-accounts/{accountId}/network/placements', {
        params: { path: { accountId }, query: { days: props.days } },
      }),
    )
      .then((r) => setRows(r.items))
      .catch((e) => setError(errorText(e)));
  }, [accountId, props.days]);
  useEffect(() => {
    setRows(null);
    setError('');
    load();
  }, [load]);

  const exclude = async (publisherId: string, excluded: boolean) => {
    setBusy(publisherId);
    setError('');
    try {
      await unwrap(
        api.PUT('/v1/ad-accounts/{accountId}/network/exclusions/{publisherId}', {
          params: { path: { accountId, publisherId } },
          body: { excluded },
        }),
      );
      load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <p className="mb-3 max-w-3xl text-[13px]">
        Every Oyklane store and website your ads showed on, by name. Clicks from robots, repeated or too fast are kept out and never
        charged. Stop any place that does not work for you; your ads stop showing there right away. Stopping one place on
        a store or website stops your ads on all of it.
      </p>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {rows === null ? (
        <p className="text-[13px] text-mute">Loading…</p>
      ) : rows.length ? (
        <DataTable
          columns={['Placement', 'Impressions', 'Viewable', 'Reached', 'Clicks', 'Not charged', 'Spent', 'Sales', 'Sales value', 'Cost per sale', '']}
          minWidth={1060}
          rows={rows.map((p) => [
            <span key="n" className={p.excluded ? 'text-mute' : ''}>
              {p.name}
              {p.excluded ? <span className="block text-[11px]">Stopped: your ads do not show here</span> : null}
            </span>,
            count(p.impressions),
            share(p.viewable, p.impressions),
            p.reach === undefined ? '—' : count(p.reach),
            count(p.clicks),
            count(p.invalidClicks),
            money(p.spend, currency),
            count(p.conversions),
            money(p.conversionValue, currency),
            p.conversions > 0 ? money((BigInt(p.spend) / BigInt(p.conversions)).toString(), currency) : '—',
            canEdit ? (
              <Button key="b" size="sm" disabled={busy === p.publisherId} onClick={() => void exclude(p.publisherId, !p.excluded)}>
                {p.excluded ? 'Show here again' : 'Stop showing here'}
              </Button>
            ) : (
              ''
            ),
          ])}
        />
      ) : (
        <p className="text-[13px] text-mute">Your ads have not shown on Oyklane stores or websites in this period.</p>
      )}
    </>
  );
}
