'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { useConnections } from '@/api/connections';
import { count, money, percent, shortDate } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import type { Ad, Channel, Page, PixelEvents, Segments, TrackedEventRow, TrackedSite, TrackingSummary } from '@/api/types';
import { ServerEvents } from '@/components/server-events';
import { Banner, Button, DataTable, Field, PageHeader, Section, Select, Stat, Status, Tabs, TextInput, Toggle } from '@/ui';
import { useUrlState, writeUrl } from '@/ui/url-state';

const TABS = ['Overview', 'Install', 'Server events', 'Audiences', 'Send to networks'] as const;
type Tab = (typeof TABS)[number];
const RANGES = { '7': 'Last 7 days', '30': 'Last 30 days', '90': 'Last 90 days' } as const;
const CHANNELS: Record<Channel, string> = {
  meta: 'Meta ads',
  google: 'Google ads',
  oyklane: 'Oyklane ads',
  search: 'Search (unpaid)',
  social: 'Social (unpaid)',
  email: 'Email',
  referral: 'Other websites',
  direct: 'Direct',
};
const SEGMENTS: { key: keyof Segments; name: string; hint: string }[] = [
  { key: 'visitors_30d', name: 'Website visitors', hint: 'Anyone who visited in the last 30 days' },
  { key: 'viewers_30d', name: 'Product viewers', hint: 'Viewed a product in the last 30 days' },
  { key: 'cart_abandoners_14d', name: 'Added to cart, did not buy', hint: 'Last 14 days' },
  { key: 'purchasers_180d', name: 'Buyers', hint: 'Bought in the last 180 days' },
];

function AddSite(props: { onAdded: (site: TrackedSite) => void }) {
  const { accountId, canEdit } = useAccount();
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      props.onAdded(
        await unwrap<TrackedSite>(
          api.POST('/v1/ad-accounts/{accountId}/tracking/sites', {
            params: { path: { accountId } },
            body: { name, domains: [domain] },
          }),
        ),
      );
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setSaving(false);
    }
  };
  return (
    <form onSubmit={add} className="grid max-w-2xl gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <Field label="Website name" htmlFor="site-name">
        <TextInput id="site-name" value={name} maxLength={100} placeholder="My store" onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Website address" htmlFor="site-domain">
        <TextInput id="site-domain" value={domain} placeholder="shop.example.com" onChange={(e) => setDomain(e.target.value)} />
      </Field>
      <Button type="submit" variant="primary" disabled={!canEdit || saving || !domain.trim()}>
        {saving ? 'Adding…' : 'Add website'}
      </Button>
      {error ? (
        <div className="sm:col-span-3">
          <Banner tone="danger">{error}</Banner>
        </div>
      ) : null}
    </form>
  );
}

function Overview({ site, days, currency }: { site: TrackedSite; days: string; currency: string | null }) {
  const { accountId } = useAccount();
  const [summary, setSummary] = useState<TrackingSummary | null>(null);
  const [ads, setAds] = useState<Ad[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    setSummary(null);
    unwrap<TrackingSummary>(
      api.GET('/v1/ad-accounts/{accountId}/tracking/summary', {
        params: { path: { accountId }, query: { siteId: site.id, days: Number(days) } },
      }),
    )
      .then((s) => !cancelled && setSummary(s))
      .catch((caught) => !cancelled && setError(errorText(caught)));
    unwrap<Page<Ad>>(api.GET('/v1/ad-accounts/{accountId}/ads', { params: { path: { accountId }, query: { limit: 100 } } }))
      .then((p) => !cancelled && setAds(p.items))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [accountId, site.id, days]);

  if (error) return <Banner tone="danger">{error}</Banner>;
  if (!summary) return <p className="text-[13px] text-mute">Loading…</p>;
  const totals = summary.conversions.reduce(
    (t, c) => ({ visitors: t.visitors + c.visitors, purchases: t.purchases + c.purchases, leads: t.leads + c.leads, value: t.value + BigInt(c.value) }),
    { visitors: 0, purchases: 0, leads: 0, value: BigInt(0) },
  );
  const adName = (id: string) => ads.find((a) => a.id === id)?.name ?? `Ad ${id.slice(-6)}`;
  return (
    <>
      {site.oyklaneStoreId ? (
        <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-3">
          <Stat label="Paid orders" value={count(summary.confirmed.purchases)} note="Sent by your store" />
          <Stat label="Sales value" value={money(summary.confirmed.value, currency)} />
          <Stat label="Buyers" value={count(totals.visitors)} />
        </div>
      ) : (
        <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Visitors" value={count(totals.visitors)} />
          <Stat label="Purchases" value={count(totals.purchases)} />
          <Stat label="Sales value" value={money(totals.value.toString(), currency)} />
          <Stat label="Leads" value={count(totals.leads)} />
        </div>
      )}
      <Section title="Where sales come from" hint="Each visit is credited to the last ad clicked in the 90 days before, or else to where the visitor came from.">
        <DataTable
          columns={['Channel', 'Visitors', 'Purchases', 'Sales value', 'Leads', 'Conversion rate']}
          leftColumns={1}
          minWidth={560}
          rows={summary.conversions.map((c) => [
            CHANNELS[c.channel] ?? c.channel,
            count(c.visitors),
            count(c.purchases),
            money(c.value, currency),
            count(c.leads),
            c.visitors ? percent((c.purchases / c.visitors) * 100) : '—',
          ])}
        />
      </Section>
      {summary.byAd.length ? (
        <Section title="Sales from your Oyklane ads" hint="From the oyk_ad tag Oyklane adds to every ad link, on every network.">
          <DataTable
            columns={['Ad', 'Purchases', 'Sales value', 'Leads']}
            leftColumns={1}
            minWidth={420}
            rows={summary.byAd.map((a) => [adName(a.adId), count(a.purchases), money(a.value, currency), count(a.leads)])}
          />
        </Section>
      ) : null}
      <Section title="Events" hint="Everything the tag received in this period.">
        {summary.events.length ? (
          <DataTable columns={['Event', 'Times', 'People']} leftColumns={1} minWidth={360} rows={summary.events.map((e) => [e.name, count(e.count), count(e.visitors)])} />
        ) : (
          <p className="text-[13px] text-mute">
            {site.oyklaneStoreId ? 'No paid orders in this period.' : 'No events yet. Install the tag, then open your website.'}
          </p>
        )}
      </Section>
    </>
  );
}

function Install({ site }: { site: TrackedSite }) {
  const { accountId } = useAccount();
  const [copied, setCopied] = useState(false);
  const [recent, setRecent] = useState<TrackedEventRow[] | null>(null);
  const load = useCallback(() => {
    unwrap<{ items: TrackedEventRow[] }>(
      api.GET('/v1/ad-accounts/{accountId}/tracking/sites/{id}/recent', { params: { path: { accountId, id: site.id } } }),
    )
      .then((r) => setRecent(r.items))
      .catch(() => setRecent([]));
  }, [accountId, site.id]);
  useEffect(() => {
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [load]);
  const copy = async () => {
    await navigator.clipboard.writeText(site.snippet).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const example = `<script>
  // On the order confirmation page:
  oyk('track', 'Purchase', {
    value: 49.90, currency: 'USD', // your store's currency
    order_id: 'ORDER-1001',
    items: [{ id: 'SKU-1', quantity: 1, price: 49.90 }],
    email: 'buyer@example.com' // optional; hashed in the browser
  });
</script>`;
  const received = (
    <Section
      title={site.oyklaneStoreId ? 'Latest orders' : '3. Check it works'}
      hint={site.oyklaneStoreId ? 'Each paid order shows here a few seconds after it is paid.' : 'Open your website in another tab. Events show here within a few seconds.'}
      actions={
        <Status tone={site.lastEventAt ? 'ok' : 'idle'}>
          {site.lastEventAt ? `Last ${site.oyklaneStoreId ? 'order' : 'event'} ${shortDate(site.lastEventAt)}` : site.oyklaneStoreId ? 'No orders yet' : 'Waiting for the first event'}
        </Status>
      }
    >
      {recent && recent.length ? (
        <DataTable
          columns={[site.oyklaneStoreId ? 'Order' : 'Event', 'Page', 'Source', 'Value', 'Received']}
          leftColumns={2}
          minWidth={620}
          rows={recent.map((e) => [
            site.oyklaneStoreId ? (e.orderId ?? e.name) : e.name,
            <span key="u" className="block max-w-80 truncate">
              {e.url || '—'}
            </span>,
            CHANNELS[e.channel] ?? e.channel,
            e.value ? money(e.value, e.currency) : '—',
            shortDate(e.receivedAt),
          ])}
        />
      ) : (
        <p className="text-[13px] text-mute">Nothing received yet.</p>
      )}
    </Section>
  );
  if (site.oyklaneStoreId) {
    return (
      <>
        <Section title="Nothing to install" hint="Your Oyklane store sends each paid order here by itself, with the ad that brought the buyer.">
          <p className="text-[13px]">
            Orders are counted as confirmed purchases and credited to the last Meta, Google or Oyklane ad clicked in the 90 days before.
            Turn on Send to networks to pass them to Meta and Google as well.
          </p>
        </Section>
        {received}
      </>
    );
  }
  return (
    <>
      <Section title="1. Add the tag to every page" hint={`Paste it inside <head> on ${site.domains.join(', ')}. It records page views by itself.`}>
        <pre className="overflow-x-auto rounded-md border border-line bg-soft p-3 text-[12px] leading-relaxed">{site.snippet}</pre>
        <div className="mt-2">
          <Button onClick={() => void copy()}>{copied ? 'Copied' : 'Copy the tag'}</Button>
        </div>
      </Section>
      <Section title="2. Track sales and leads" hint="Add one line where they happen. Use: ViewContent, AddToCart, InitiateCheckout, Purchase, Lead, CompleteRegistration, or your own name.">
        <pre className="overflow-x-auto rounded-md border border-line bg-soft p-3 text-[12px] leading-relaxed">{example}</pre>
      </Section>
      {received}
    </>
  );
}

function Audiences({ site }: { site: TrackedSite }) {
  const { accountId } = useAccount();
  const [segments, setSegments] = useState<Segments | null>(null);
  useEffect(() => {
    unwrap<Segments>(api.GET('/v1/ad-accounts/{accountId}/tracking/sites/{id}/audiences', { params: { path: { accountId, id: site.id } } }))
      .then(setSegments)
      .catch(() => setSegments(null));
  }, [accountId, site.id]);
  return (
    <Section title="Audiences from your website" hint="Built from the tag, kept up to date. Use them to reach people again on Oyklane's network.">
      <DataTable
        columns={['Audience', 'Who', 'People']}
        leftColumns={2}
        minWidth={480}
        rows={SEGMENTS.map((s) => [s.name, s.hint, segments ? count(segments[s.key]) : '…'])}
      />
      <p className="mt-2 text-[12px] text-mute">
        Meta and Google build their own audiences from the events Oyklane sends them (see Send to networks).
      </p>
    </Section>
  );
}

function SendToNetworks({ site, onSaved }: { site: TrackedSite; onSaved: (s: TrackedSite) => void }) {
  const { accountId, canEdit } = useAccount();
  const { items: connections } = useConnections();
  const meta = connections?.find((c) => c.networkKey === 'meta');
  const google = connections?.find((c) => c.networkKey === 'google');
  const [pixels, setPixels] = useState<PixelEvents[]>([]);
  const [pixelId, setPixelId] = useState(site.metaPixelId ?? '');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!meta?.ready) return;
    unwrap<{ items: PixelEvents[] }>(api.GET('/v1/ad-accounts/{accountId}/events', { params: { path: { accountId }, query: { networkKey: 'meta', refresh: 'false' } } }))
      .then((r) => setPixels(r.items))
      .catch(() => setPixels([]));
  }, [accountId, meta?.ready]);
  const save = async (body: { forwardMeta?: boolean; forwardGoogle?: boolean; metaPixelId?: string | null }) => {
    setError('');
    try {
      onSaved(
        await unwrap<TrackedSite>(
          api.PATCH('/v1/ad-accounts/{accountId}/tracking/sites/{id}', { params: { path: { accountId, id: site.id } }, body }),
        ),
      );
    } catch (caught) {
      setError(errorText(caught));
    }
  };
  return (
    <>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <Section title="Meta (Conversions API)" hint="Sends every event to your Meta Pixel from Oyklane's server, so Meta optimises and builds audiences on them.">
        {!meta?.ready ? (
          <p className="text-[13px]">
            Connect Meta first.{' '}
            <Link href="/settings" className="font-semibold text-brand">
              Go to Settings
            </Link>
          </p>
        ) : (
          <div className="space-y-3">
            <Field label="Meta Pixel" htmlFor="pixel" hint="Share the Pixel with Oyklane in Meta Business Suite too (Settings ▸ Data sources ▸ Datasets ▸ Assign partners).">
              <Select id="pixel" className="max-w-96" value={pixelId} onChange={(e) => setPixelId(e.target.value)} disabled={!canEdit}>
                <option value="">Choose a Pixel</option>
                {pixels.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.id})
                  </option>
                ))}
              </Select>
            </Field>
            <div className="flex items-center gap-3 text-[13px]">
              <Toggle label="Send events to Meta" checked={site.forwardMeta} disabled={!canEdit} onChange={(on) => void save({ forwardMeta: on, metaPixelId: pixelId || null })} />
              <span>{site.forwardMeta ? `Sending to Pixel ${site.metaPixelId}` : 'Off'}</span>
            </div>
          </div>
        )}
      </Section>
      <Section title="Google (click conversions)" hint="Purchases and leads from Google ad clicks are uploaded to your Google Ads account, under conversion actions Oyklane creates.">
        {!google?.ready ? (
          <p className="text-[13px]">
            Connect Google first.{' '}
            <Link href="/settings" className="font-semibold text-brand">
              Go to Settings
            </Link>
          </p>
        ) : (
          <div className="flex items-center gap-3 text-[13px]">
            <Toggle label="Send conversions to Google" checked={site.forwardGoogle} disabled={!canEdit} onChange={(on) => void save({ forwardGoogle: on })} />
            <span>{site.forwardGoogle ? 'Sending purchases and leads' : 'Off'}</span>
          </div>
        )}
      </Section>
    </>
  );
}

export default function TrackingPage() {
  const { accountId } = useAccount();
  const [sites, setSites] = useState<TrackedSite[] | null>(null);
  const opened = useSearchParams().get('site');
  const [chosen, setChosen] = useState('');
  const siteId = chosen || (sites?.find((s) => s.id === opened) ?? sites?.[0])?.id || '';
  const setSiteId = (id: string) => {
    setChosen(id);
    writeUrl({ site: id });
  };
  const [tab, setTab] = useUrlState<Tab>('tab', 'Overview', TABS);
  const [days, setDays] = useUrlState<keyof typeof RANGES>('days', '30', Object.keys(RANGES) as (keyof typeof RANGES)[]);
  const [adding, setAdding] = useState(false);
  const [currency, setCurrency] = useState<string | null>(null);

  useEffect(() => {
    unwrap<{ items: TrackedSite[] }>(api.GET('/v1/ad-accounts/{accountId}/tracking/sites', { params: { path: { accountId } } }))
      .then((r) => {
        setSites(r.items);
      })
      .catch(() => setSites([]));
    // The account's currency, as the reports show it.
    const today = new Date().toISOString().slice(0, 10);
    unwrap<{ currency: string | null }>(
      api.GET('/v1/ad-accounts/{accountId}/insights', { params: { path: { accountId }, query: { level: 'campaign', since: today, until: today } } }),
    )
      .then((r) => setCurrency(r.currency))
      .catch(() => undefined);
  }, [accountId]);

  const site = sites?.find((s) => s.id === siteId) ?? null;
  const replace = (updated: TrackedSite) => setSites((list) => (list ?? []).map((s) => (s.id === updated.id ? updated : s)));

  return (
    <>
      <PageHeader
        title="Tracking"
        subtitle="Visits, sales and leads on your website in one place, credited to Meta, Google and Oyklane ads."
        actions={
          site ? (
            <Select aria-label="Date range" className="max-w-40" value={days} onChange={(e) => setDays(e.target.value as typeof days)}>
              {Object.entries(RANGES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          ) : null
        }
      />
      {sites === null ? <p className="text-[13px] text-mute">Loading…</p> : null}
      {sites && (sites.length === 0 || adding) ? (
        <Section title="Add your website" hint="Any website: Shopify, WooCommerce, your own. Oyklane stores are tracked already.">
          <AddSite
            onAdded={(s) => {
              setSites((list) => [...(list ?? []), s]);
              setSiteId(s.id);
              setTab('Install');
              setAdding(false);
            }}
          />
        </Section>
      ) : null}
      {site ? (
        <>
          <div className="mb-2 flex flex-wrap items-center gap-3">
            {sites!.length > 1 ? (
              <Select aria-label="Website" className="max-w-72" value={site.id} onChange={(e) => setSiteId(e.target.value)}>
                {sites!.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            ) : (
              <b className="text-[14px]">{site.name}</b>
            )}
            <span className="text-[12px] text-mute">
              {site.oyklaneStoreId ? 'Oyklane store · paid orders sent by the store' : `${site.domains.join(', ')} · Tag ${site.tagId}`}
            </span>
            <span className="flex-1" />
            {!adding ? <Button onClick={() => setAdding(true)}>+ Add website</Button> : null}
          </div>
          <div className="mb-3">
            {/* A store sends its orders itself: its "Install" tab lists them instead. */}
            <Tabs
              items={TABS.map((t) => (site.oyklaneStoreId && t === 'Install' ? 'Orders' : t))}
              active={site.oyklaneStoreId && tab === 'Install' ? 'Orders' : tab}
              onChange={(t) => setTab((t === 'Orders' ? 'Install' : t) as Tab)}
            />
          </div>
          {tab === 'Overview' ? <Overview site={site} days={days} currency={currency} /> : null}
          {tab === 'Install' ? <Install site={site} /> : null}
          {tab === 'Server events' ? <ServerEvents site={site} /> : null}
          {tab === 'Audiences' ? <Audiences site={site} /> : null}
          {tab === 'Send to networks' ? <SendToNetworks site={site} onSaved={replace} /> : null}
        </>
      ) : null}
      <p className="mt-4 text-[12px] text-mute">
        The tag uses its own first-party cookie and never sends emails or phone numbers as text. Your Meta and Google pixel counts
        stay in{' '}
        <Link href="/events" className="text-brand">
          Network events
        </Link>
        .
      </p>
    </>
  );
}
