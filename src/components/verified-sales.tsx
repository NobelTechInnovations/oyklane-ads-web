'use client';

import { useEffect, useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { count, money } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import type { Ad } from '@/api/types';
import { Banner, DataTable, Select } from '@/ui';

interface Numbers {
  conversions: number;
  value: string;
}
interface NetworkRow {
  networkKey: string;
  spend: string;
  claimed: Numbers;
  verified: Numbers | null;
  counts: 'purchases' | 'results' | null;
  verifiedShare: number | null;
  claimedRoas: number | null;
  verifiedRoas: number | null;
  ads: {
    adId: string;
    spend: string;
    claimed: Numbers;
    verified: Numbers | null;
  }[];
}
interface Report {
  currency: string | null;
  since: string;
  until: string;
  timezone: string;
  networks: NetworkRow[];
}

const NAMES: Record<string, string> = {
  meta: 'Meta',
  google: 'Google',
  oyklane: 'Oyklane',
  amazon: 'Amazon',
};
const name = (key: string) => NAMES[key] ?? key;
const roas = (value: number | null) => (value === null ? '—' : `${value.toFixed(2)}×`);
const conversions = (n: number) => (Number.isInteger(n) ? count(n) : n.toFixed(1));

/**
 * What each network says its ads brought, beside the sales Oyklane saw on the seller's own website
 * or store after a click on that network's ads. Networks count generously (views, estimates, the
 * same sale claimed by two networks); this shows the gap.
 */
export function VerifiedSales(props: { days: number }) {
  const { accountId } = useAccount();
  const days = Math.min(90, props.days);
  const [report, setReport] = useState<Report | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [network, setNetwork] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setReport(null);
    setError('');
    unwrap<Report>(
      api.GET('/v1/ad-accounts/{accountId}/insights/verified', {
        params: { path: { accountId }, query: { days } },
      }),
    )
      .then((r) => {
        if (cancelled) return;
        setReport(r);
        setNetwork((current) => (r.networks.some((n) => n.networkKey === current) ? current : (r.networks[0]?.networkKey ?? '')));
      })
      .catch((e) => !cancelled && setError(errorText(e)));
    unwrap<{ items: Ad[] }>(
      api.GET('/v1/ad-accounts/{accountId}/ads', {
        params: { path: { accountId }, query: { limit: 100 } },
      }),
    )
      .then((r) => !cancelled && setNames(Object.fromEntries(r.items.map((a) => [a.id, a.name]))))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [accountId, days]);

  if (error) return <Banner tone="danger">{error}</Banner>;
  if (!report) return <p className="text-[13px] text-mute">Loading…</p>;
  const currency = report.currency;
  const chosen = report.networks.find((n) => n.networkKey === network);
  return (
    <>
      <p className="mb-3 max-w-3xl text-[13px]">
        Each network counts results its own way: Meta also counts people who saw an ad without clicking it, Google adds sales it estimates,
        and both can count the same sale. Oyklane counts each sale once, on your website or store, for the last ad clicked. Full days{' '}
        {report.since} to {report.until}.
      </p>
      {report.networks.length ? (
        <DataTable
          columns={['Network', 'Spent', 'Network reports', 'Oyklane saw', 'Seen', 'Return reported', 'Return seen']}
          minWidth={760}
          rows={report.networks.map((n) => [
            <span key="n">
              {name(n.networkKey)}
              {n.counts === 'purchases' ? <span className="block text-[11px] text-mute">Purchases only</span> : null}
            </span>,
            money(n.spend, currency),
            conversions(n.claimed.conversions),
            n.verified ? count(n.verified.conversions) : 'Not visible',
            n.verifiedShare === null ? '—' : `${Math.round(n.verifiedShare * 100)}%`,
            roas(n.claimedRoas),
            roas(n.verifiedRoas),
          ])}
        />
      ) : (
        <p className="text-[13px] text-mute">No results reported in this period.</p>
      )}
      {report.networks.some((n) => n.verified === null) ? (
        <p className="mt-2 text-[12px] text-mute">Amazon sales happen on Amazon, so Oyklane cannot see them.</p>
      ) : null}
      {chosen && chosen.ads.length ? (
        <div className="mt-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold">By ad</h3>
            <Select aria-label="Network" className="max-w-40" value={network} onChange={(e) => setNetwork(e.target.value)}>
              {report.networks.map((n) => (
                <option key={n.networkKey} value={n.networkKey}>
                  {name(n.networkKey)}
                </option>
              ))}
            </Select>
          </div>
          <DataTable
            columns={['Ad', 'Spent', 'Network reports', 'Oyklane saw', 'Sales value reported', 'Sales value seen']}
            minWidth={760}
            rows={chosen.ads.map((a) => [
              names[a.adId] ?? 'Ad',
              money(a.spend, currency),
              conversions(a.claimed.conversions),
              a.verified ? count(a.verified.conversions) : 'Not visible',
              money(a.claimed.value, currency),
              a.verified ? money(a.verified.value, currency) : '—',
            ])}
          />
        </div>
      ) : null}
    </>
  );
}
