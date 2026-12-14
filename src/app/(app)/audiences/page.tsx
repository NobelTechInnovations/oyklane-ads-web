'use client';

import { useEffect, useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { errorText, unwrap } from '@/api/request';
import type { AudienceRow, Connection, TrackedSite } from '@/api/types';
import { NETWORK_KEYS, NetworkGate } from '@/components/network-gate';
import { Banner, Button, DataTable, Field, PageHeader, Section, Select, TextInput } from '@/ui';
import { useUrlState } from '@/ui/url-state';

const SEGMENTS = {
  purchasers_180d: 'Buyers (180 days)',
  cart_abandoners_14d: 'Added to cart, did not buy (14 days)',
  viewers_30d: 'Product viewers (30 days)',
  visitors_30d: 'Website visitors (30 days)',
} as const;

/** Meta lookalike from an Oyk Tag segment: hashed emails and phones only. */
function MakeLookalike(props: { onMade: () => void }) {
  const { accountId, canEdit } = useAccount();
  const [sites, setSites] = useState<TrackedSite[]>([]);
  const [siteId, setSiteId] = useState('');
  const [segment, setSegment] = useState<keyof typeof SEGMENTS>('purchasers_180d');
  const [country, setCountry] = useState('');
  const [percent, setPercent] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  useEffect(() => {
    unwrap<{ items: TrackedSite[] }>(api.GET('/v1/ad-accounts/{accountId}/tracking/sites', { params: { path: { accountId } } }))
      .then((r) => {
        setSites(r.items);
        setSiteId((id) => id || r.items[0]?.id || '');
      })
      .catch(() => setSites([]));
  }, [accountId]);
  if (!canEdit || sites.length === 0) return null;
  const make = async () => {
    setBusy(true);
    setError('');
    setDone('');
    try {
      const made = await unwrap<{ name: string; people: number }>(
        api.POST('/v1/ad-accounts/{accountId}/audiences/lookalikes', {
          params: { path: { accountId } },
          body: { networkKey: 'meta', siteId, segment, country, percent: Number(percent) },
        }),
      );
      setDone(`Made “${made.name}” from ${made.people.toLocaleString()} people. Meta fills it within a few hours.`);
      props.onMade();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Make a lookalike" hint="People like your best customers. Oyklane sends Meta only hashed emails and phones from your website, never names or addresses.">
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {done ? <Banner tone="ok">{done}</Banner> : null}
      <div className="grid max-w-3xl gap-3 sm:grid-cols-4 sm:items-end">
        <Field label="Website" htmlFor="lal-site">
          <Select id="lal-site" value={siteId} onChange={(e) => setSiteId(e.target.value)}>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Based on" htmlFor="lal-seg">
          <Select id="lal-seg" value={segment} onChange={(e) => setSegment(e.target.value as keyof typeof SEGMENTS)}>
            {Object.entries(SEGMENTS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Country (2 letters)" htmlFor="lal-country">
          <TextInput id="lal-country" maxLength={2} placeholder="GB" value={country} onChange={(e) => setCountry(e.target.value.toUpperCase())} />
        </Field>
        <Field label="Size" htmlFor="lal-size">
          <Select id="lal-size" value={percent} onChange={(e) => setPercent(e.target.value)}>
            {[1, 2, 3, 5, 10].map((p) => (
              <option key={p} value={p}>
                {p}% {p === 1 ? '(closest)' : p === 10 ? '(widest)' : ''}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="mt-3">
        <Button variant="primary" disabled={busy || !siteId || country.length !== 2} onClick={() => void make()}>
          {busy ? 'Making…' : 'Make lookalike on Meta'}
        </Button>
      </div>
    </Section>
  );
}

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
  const [networkKey, setNetworkKey] = useUrlState<string>('network', 'meta', NETWORK_KEYS);
  return (
    <>
      <PageHeader title="Audiences" subtitle="The audiences saved in your ad account." />
      <NetworkGate networkKey={networkKey} onChange={setNetworkKey}>
        {(connection) => (
          <>
            {connection.networkKey === 'meta' ? <MakeLookalike onMade={() => undefined} /> : null}
            <Audiences connection={connection} />
          </>
        )}
      </NetworkGate>
    </>
  );
}
