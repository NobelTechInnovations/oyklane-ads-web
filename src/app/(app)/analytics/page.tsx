'use client';

import { useEffect, useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { count, dayString, money, percent } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import type { BreakdownRow, Connection } from '@/api/types';
import { NETWORK_KEYS, NetworkGate } from '@/components/network-gate';
import { AskData } from '@/components/ask-data';
import { NetworkPlacements } from '@/components/network-placements';
import { VerifiedSales } from '@/components/verified-sales';
import { Banner, Button, DataTable, PageHeader, Select, Tabs } from '@/ui';
import { useUrlState } from '@/ui/url-state';

const DIMENSIONS = { age: 'Age', gender: 'Gender', country: 'Country', region: 'Region', placement: 'Placement', device: 'Device' } as const;
type Dimension = keyof typeof DIMENSIONS;
const RANGES = { '7': 'Last 7 days', '30': 'Last 30 days', '90': 'Last 90 days' } as const;
const VIEWS = ['Audience', 'Verified sales', 'Stores and websites'] as const;
type View = (typeof VIEWS)[number];

function Breakdown({ connection, dimension, range }: { connection: Connection; dimension: Dimension; range: keyof typeof RANGES }) {
  const { accountId } = useAccount();
  const [rows, setRows] = useState<BreakdownRow[] | null>(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const currency = connection.account?.currency ?? null;

  useEffect(() => {
    let cancelled = false;
    setRows(null);
    setError('');
    const query = {
      networkKey: connection.networkKey,
      dimension,
      since: dayString(Number(range) - 1),
      until: dayString(0),
      refresh: tick > 0 ? ('true' as const) : ('false' as const),
    };
    unwrap<{ items: BreakdownRow[] }>(api.GET('/v1/ad-accounts/{accountId}/analytics', { params: { path: { accountId }, query } }))
      .then((r) => !cancelled && setRows(r.items))
      .catch((caught) => !cancelled && (setError(errorText(caught)), setRows([])));
    return () => {
      cancelled = true;
    };
  }, [accountId, connection.networkKey, dimension, range, tick]);

  const total = (rows ?? []).reduce((t, r) => t + BigInt(r.spend), BigInt(0));
  return (
    <>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <DataTable
        columns={[DIMENSIONS[dimension], 'Spent', 'Share', 'Impressions', 'Reach', 'Clicks', 'CTR', 'Purchases', 'ROAS']}
        leftColumns={1}
        rows={(rows ?? []).map((r) => {
          const spend = BigInt(r.spend);
          return [
            r.label,
            money(r.spend, currency),
            total > BigInt(0) ? percent((Number(spend) / Number(total)) * 100) : '—',
            count(r.impressions),
            count(r.reach),
            count(r.clicks),
            r.impressions ? percent((r.clicks / r.impressions) * 100) : '—',
            count(r.conversions),
            spend > BigInt(0) ? (Number(BigInt(r.conversionValue)) / Number(spend)).toFixed(2) : '—',
          ];
        })}
      />
      {rows === null ? <p className="mt-3 text-[13px] text-mute">Loading from {connection.name}…</p> : null}
      {rows && rows.length === 0 && !error ? <p className="mt-3 text-[13px] text-mute">No results in this period.</p> : null}
      <div className="mt-3 flex items-center gap-3">
        <Button onClick={() => setTick((t) => t + 1)}>Refresh</Button>
        <span className="text-[12px] text-mute">
          Your whole ad account, as {connection.name} reports it. Reach here is people reached in each row over the whole period.
        </span>
      </div>
    </>
  );
}

export default function AnalyticsPage() {
  const [networkKey, setNetworkKey] = useUrlState<string>('network', 'meta', NETWORK_KEYS);
  const [dimension, setDimension] = useUrlState<Dimension>('by', 'age', Object.keys(DIMENSIONS) as Dimension[]);
  const [range, setRange] = useUrlState<keyof typeof RANGES>('days', '30', Object.keys(RANGES) as (keyof typeof RANGES)[]);
  const [view, setView] = useUrlState<View>('view', 'Audience', VIEWS);
  const labels = Object.values(DIMENSIONS);
  return (
    <>
      <PageHeader
        title="Analytics"
        subtitle="Who saw your ads and where, and the sales behind them, across your whole ad account."
        actions={
          <Select aria-label="Date range" className="max-w-40" value={range} onChange={(e) => setRange(e.target.value as typeof range)}>
            {Object.entries(RANGES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        }
      />
      <AskData />
      <div className="mb-4">
        <Tabs items={[...VIEWS]} active={view} onChange={(v) => setView(v as View)} />
      </div>
      {view === 'Verified sales' ? <VerifiedSales days={Number(range)} /> : null}
      {view === 'Stores and websites' ? <NetworkPlacements days={Number(range)} /> : null}
      {view === 'Audience' ? (
        <NetworkGate networkKey={networkKey} onChange={setNetworkKey}>
          {(connection) => (
            <>
              <div className="mb-2">
                <Tabs
                  items={labels}
                  active={DIMENSIONS[dimension]}
                  onChange={(label) => setDimension((Object.keys(DIMENSIONS) as Dimension[]).find((d) => DIMENSIONS[d] === label)!)}
                />
              </div>
              <Breakdown connection={connection} dimension={dimension} range={range} />
            </>
          )}
        </NetworkGate>
      ) : null}
    </>
  );
}
