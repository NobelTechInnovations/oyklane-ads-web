'use client';

import { useEffect, useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { errorText, unwrap } from '@/api/request';
import type { AudienceRow, Connection } from '@/api/types';
import { NetworkGate } from '@/components/network-gate';
import { Banner, Button, DataTable, PageHeader } from '@/ui';

const size = (low: number | null, high: number | null) => {
  if (low === null && high === null) return '—';
  if (low !== null && high !== null && low !== high) return `${low.toLocaleString()}–${high.toLocaleString()}`;
  return (low ?? high)!.toLocaleString();
};

function Audiences({ connection }: { connection: Connection }) {
  const { accountId } = useAccount();
  const [rows, setRows] = useState<AudienceRow[] | null>(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setRows(null);
    const query = { networkKey: connection.networkKey, refresh: tick > 0 ? ('true' as const) : ('false' as const) };
    unwrap<{ items: AudienceRow[] }>(api.GET('/v1/ad-accounts/{accountId}/audiences', { params: { path: { accountId }, query } }))
      .then((r) => !cancelled && setRows(r.items))
      .catch((caught) => !cancelled && (setError(errorText(caught)), setRows([])));
    return () => {
      cancelled = true;
    };
  }, [accountId, connection.networkKey, tick]);
  return (
    <>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <DataTable
        columns={['Audience', 'Type', 'Size', 'Status']}
        leftColumns={2}
        rows={(rows ?? []).map((a) => [a.name, a.type, size(a.sizeLow, a.sizeHigh), a.status ?? '—'])}
      />
      {rows === null ? <p className="mt-3 text-[13px] text-mute">Loading from {connection.name}…</p> : null}
      {rows && rows.length === 0 && !error ? <p className="mt-3 text-[13px] text-mute">No audiences in this ad account yet.</p> : null}
      <div className="mt-3 flex items-center gap-3">
        <Button onClick={() => setTick((t) => t + 1)}>Refresh</Button>
        <span className="text-[12px] text-mute">Custom, website, engagement and lookalike audiences in your ad account. Create and edit them in {connection.name}.</span>
      </div>
    </>
  );
}

export default function AudiencesPage() {
  const [networkKey, setNetworkKey] = useState('meta');
  return (
    <>
      <PageHeader title="Audiences" subtitle="The audiences saved in your ad account." />
      <NetworkGate networkKey={networkKey} onChange={setNetworkKey}>
        {(connection) => <Audiences connection={connection} />}
      </NetworkGate>
    </>
  );
}
