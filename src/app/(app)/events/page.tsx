'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { shortDate } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import type { Connection, PixelEvents, TrackingSummary } from '@/api/types';
import { NETWORK_KEYS, NetworkGate } from '@/components/network-gate';
import { Banner, Button, DataTable, PageHeader, Section, Status } from '@/ui';
import { useUrlState } from '@/ui/url-state';

const DAY_MS = 86_400_000;

function Events({ connection }: { connection: Connection }) {
  const { accountId } = useAccount();
  const [pixels, setPixels] = useState<PixelEvents[] | null>(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setPixels(null);
    const query = { networkKey: connection.networkKey, refresh: tick > 0 ? ('true' as const) : ('false' as const) };
    unwrap<{ items: PixelEvents[] }>(api.GET('/v1/ad-accounts/{accountId}/events', { params: { path: { accountId }, query } }))
      .then((r) => !cancelled && setPixels(r.items))
      .catch((caught) => !cancelled && (setError(errorText(caught)), setPixels([])));
    return () => {
      cancelled = true;
    };
  }, [accountId, connection.networkKey, tick]);
  return (
    <>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {pixels === null ? <p className="text-[13px] text-mute">Loading from {connection.name}…</p> : null}
      {pixels && pixels.length === 0 && !error ? <p className="text-[13px] text-mute">No Pixel or dataset in this ad account yet.</p> : null}
      {(pixels ?? []).map((pixel) => {
        const recent = pixel.lastFiredAt && Date.now() - new Date(pixel.lastFiredAt).getTime() < DAY_MS;
        return (
          <Section
            key={pixel.id}
            title={pixel.name}
            hint={`ID ${pixel.id}`}
            actions={
              <Status tone={recent ? 'ok' : pixel.lastFiredAt ? 'warn' : 'idle'}>
                {pixel.lastFiredAt ? `Last event ${shortDate(pixel.lastFiredAt)}` : 'No events yet'}
              </Status>
            }
          >
            {pixel.events.length ? (
              <DataTable columns={['Event', 'Last 7 days']} leftColumns={1} minWidth={320} rows={pixel.events.map((e) => [e.name, e.count.toLocaleString()])} />
            ) : (
              <p className="text-[13px] text-mute">No events in the last 7 days.</p>
            )}
          </Section>
        );
      })}
      <div className="mt-3 flex items-center gap-3">
        <Button onClick={() => setTick((t) => t + 1)}>Refresh</Button>
        <span className="text-[12px] text-mute">Counts are {connection.name}&apos;s own, as its events manager shows them.</span>
      </div>
    </>
  );
}

/** Oyklane's own events: Oyk Tag, Conversions API and store orders, across every website. */
function OyklaneEvents() {
  const { accountId } = useAccount();
  const [summary, setSummary] = useState<TrackingSummary | null>(null);
  useEffect(() => {
    unwrap<TrackingSummary>(api.GET('/v1/ad-accounts/{accountId}/tracking/summary', { params: { path: { accountId }, query: { days: 7 } } }))
      .then(setSummary)
      .catch(() => setSummary(null));
  }, [accountId]);
  return (
    <Section
      title="Oyklane"
      hint="Events from the Oyk Tag, your server (Conversions API) and your Oyklane store, last 7 days."
      actions={
        <span className="flex gap-3 text-[12px] font-semibold">
          <Link href="/tracking" className="text-brand">
            Tracking
          </Link>
          <Link href="/conversions" className="text-brand">
            Conversions
          </Link>
        </span>
      }
    >
      {summary && summary.events.length ? (
        <DataTable
          columns={['Event', 'Last 7 days', 'People']}
          leftColumns={1}
          minWidth={320}
          rows={summary.events.map((e) => [e.name, e.count.toLocaleString(), e.visitors.toLocaleString()])}
        />
      ) : (
        <p className="text-[13px] text-mute">{summary ? 'No events in the last 7 days.' : 'Loading…'}</p>
      )}
    </Section>
  );
}

export default function EventsPage() {
  const [networkKey, setNetworkKey] = useUrlState<string>('network', 'meta', NETWORK_KEYS);
  return (
    <>
      <PageHeader title="Network events" subtitle="What Oyklane, your Meta Pixel and your Google conversions have received, as each counts them." />
      <OyklaneEvents />
      <NetworkGate networkKey={networkKey} onChange={setNetworkKey}>
        {(connection) => <Events connection={connection} />}
      </NetworkGate>
    </>
  );
}
