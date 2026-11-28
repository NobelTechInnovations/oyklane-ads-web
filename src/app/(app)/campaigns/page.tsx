'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { count, dayString, money, percent, rupees } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import type { Ad, AdSet, Campaign, ConfiguredStatus, InsightNumbers, Insights, Page } from '@/api/types';
import { Delivery } from '@/components/delivery';
import { Banner, Button, Chip, DataTable, PageHeader, Select, Tabs, TextInput, Toggle } from '@/ui';

type Level = 'Campaigns' | 'Ad sets' | 'Ads';
type Row = Campaign | AdSet | Ad;
const LEVELS: Level[] = ['Campaigns', 'Ad sets', 'Ads'];
const METRICS = ['Impressions', 'Clicks', 'CTR', 'CPC', 'CPM', 'Spent'];
const INSIGHT_LEVEL = { Campaigns: 'campaign', 'Ad sets': 'ad_set', Ads: 'ad' } as const;
const RANGES = { '1': 'Today', '7': 'Last 7 days', '30': 'Last 30 days', '90': 'Last 90 days' } as const;

/** The metric cells, or dashes where a network has reported nothing yet. */
function metricCells(n: InsightNumbers | undefined, currency: string | null) {
  if (!n) return METRICS.map(() => '—');
  return [count(n.impressions), count(n.clicks), percent(n.ctr), money(n.cpc, currency), money(n.cpm, currency), money(n.spend, currency)];
}

/** Totals of several rows, with the rates worked out again from the sums. */
function sum(rows: InsightNumbers[]): InsightNumbers | undefined {
  if (rows.length === 0) return undefined;
  const spend = rows.reduce((t, r) => t + BigInt(r.spend), BigInt(0));
  const impressions = rows.reduce((t, r) => t + r.impressions, 0);
  const clicks = rows.reduce((t, r) => t + r.clicks, 0);
  return {
    spend: spend.toString(),
    impressions,
    clicks,
    ctr: impressions > 0 ? (clicks / impressions) * 100 : null,
    cpc: clicks > 0 ? (spend / BigInt(clicks)).toString() : null,
    cpm: impressions > 0 ? ((spend * BigInt(1000)) / BigInt(impressions)).toString() : null,
  };
}
const THIRD: Record<Level, string> = { Campaigns: 'Goal', 'Ad sets': 'Budget', Ads: 'Version' };
const GOALS = { sales: 'Sales', traffic: 'Website visits', leads: 'Leads', awareness: 'Awareness' };
const PATHS = {
  Campaigns: '/v1/ad-accounts/{accountId}/campaigns',
  'Ad sets': '/v1/ad-accounts/{accountId}/ad-sets',
  Ads: '/v1/ad-accounts/{accountId}/ads',
} as const;

export default function CampaignsPage() {
  const { accountId, canEdit } = useAccount();
  const [level, setLevel] = useState<Level>('Campaigns');
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [adSet, setAdSet] = useState<AdSet | null>(null);
  // Rows remember the tab they were loaded for, so a tab switch never shows them under other columns.
  const [loaded, setLoaded] = useState<{ level: Level; rows: Row[] }>({ level: 'Campaigns', rows: [] });
  const rows = loaded.level === level ? loaded.rows : [];
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [show, setShow] = useState<'all' | 'active' | 'off' | 'draft'>('all');
  const [range, setRange] = useState<keyof typeof RANGES>('7');
  const [insights, setInsights] = useState<Insights | null>(null);

  useEffect(() => {
    let cancelled = false;
    const query = { level: INSIGHT_LEVEL[level], since: dayString(Number(range) - 1), until: dayString(0) };
    unwrap<Insights>(api.GET('/v1/ad-accounts/{accountId}/insights', { params: { path: { accountId }, query } }))
      .then((result) => !cancelled && setInsights(result))
      .catch(() => !cancelled && setInsights(null));
    return () => {
      cancelled = true;
    };
  }, [accountId, level, range]);
  const numbersOf = (id: string) => insights?.items.find((item) => item.id === id);
  const currency = insights?.currency ?? null;

  const load = useCallback(
    async (more: string | null) => {
      setLoading(true);
      setError('');
      const query = {
        limit: 50,
        ...(more ? { cursor: more } : {}),
        ...(level === 'Ad sets' && campaign ? { campaignId: campaign.id } : {}),
        ...(level === 'Ads' && adSet ? { adSetId: adSet.id } : {}),
      };
      try {
        const page = await unwrap<Page<Row>>(
          api.GET(PATHS[level], { params: { path: { accountId }, query } } as never),
        );
        setLoaded((existing) => ({
          level,
          rows: more && existing.level === level ? [...existing.rows, ...page.items] : page.items,
        }));
        setCursor(page.nextCursor);
      } catch (caught) {
        setError(errorText(caught));
      } finally {
        setLoading(false);
      }
    },
    [accountId, level, campaign, adSet],
  );
  useEffect(() => {
    void load(null);
  }, [load]);

  // While something is being sent or reviewed, look again every few seconds.
  const waiting = rows.some((r) => r.effective.state === 'publishing' || r.effective.state === 'in_review');
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => void load(null), 8000);
    return () => clearTimeout(timer);
  }, [waiting, load, rows]);

  const setStatus = async (row: Row, status: ConfiguredStatus) => {
    try {
      const path = PATHS[level] + '/{id}';
      const updated = await unwrap<Row>(
        api.PATCH(path as never, { params: { path: { accountId, id: row.id } }, body: { status } } as never),
      );
      setLoaded((existing) => ({ ...existing, rows: existing.rows.map((r) => (r.id === row.id ? updated : r)) }));
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  const open = (row: Row) => {
    if (level === 'Campaigns') {
      setCampaign(row as Campaign);
      setAdSet(null);
      setLevel('Ad sets');
    } else if (level === 'Ad sets') {
      setAdSet(row as AdSet);
      setLevel('Ads');
    }
  };
  const editLink = (row: Row) => {
    if (level === 'Campaigns') return `/create?campaign=${row.id}`;
    if (level === 'Ad sets') return `/create?adSet=${row.id}&step=1`;
    return `/create?ad=${row.id}&step=2`;
  };
  const third = (row: Row) => {
    if (level === 'Campaigns') return GOALS[(row as Campaign).objective];
    if (level === 'Ad sets') {
      const set = row as AdSet;
      return `${rupees(set.budget)} ${set.budgetType === 'daily' ? 'daily' : 'total'}`;
    }
    const ad = row as Ad;
    return `v${ad.current.number} · ${ad.current.reviewState.replace('_', ' ')}`;
  };

  const visible = rows.filter((row) => {
    if (search && !row.name.toLowerCase().includes(search.trim().toLowerCase())) return false;
    if (show === 'active') return row.status === 'active';
    if (show === 'off') return row.status === 'paused';
    if (show === 'draft') return row.status === 'draft';
    return row.status !== 'archived';
  });
  const tableRows = visible.map((row) => [
    <Toggle
      key="on"
      label={`Turn ${row.name} on or off`}
      checked={row.status === 'active'}
      disabled={!canEdit || row.status === 'archived'}
      onChange={(on) => void setStatus(row, on ? 'active' : 'paused')}
    />,
    <div key="name" className="text-left">
      {level === 'Ads' ? (
        <Link href={editLink(row)} className="font-medium text-brand">
          {row.name}
        </Link>
      ) : (
        <button type="button" onClick={() => open(row)} className="cursor-pointer text-left font-semibold text-brand hover:underline">
          {row.name}
        </button>
      )}
      <div className="text-[12px]">
        <Link href={editLink(row)} className="text-mute hover:text-brand">
          Edit
        </Link>
      </div>
    </div>,
    <Delivery key="delivery" effective={row.effective} />,
    third(row),
    ...metricCells(numbersOf(row.id), currency),
  ]);
  const totals = sum(visible.map((row) => numbersOf(row.id)).filter((n): n is NonNullable<typeof n> => Boolean(n)));

  return (
    <>
      <PageHeader title="Campaigns" subtitle="Campaign › Ad set › Ad, across every connected network." />
      <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white p-2">
        {canEdit ? (
          <Link href="/create" className="rounded-md bg-brand px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-brand-dark">
            + Create
          </Link>
        ) : null}
        <TextInput
          aria-label="Search by name"
          className="max-w-64"
          placeholder={`Search ${level.toLowerCase()} by name`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select aria-label="Show" className="max-w-40" value={show} onChange={(e) => setShow(e.target.value as typeof show)}>
          <option value="all">All (not archived)</option>
          <option value="active">On</option>
          <option value="off">Off</option>
          <option value="draft">Drafts</option>
        </Select>
        <span className="flex-1" />
        <Select aria-label="Date range" className="max-w-40" value={range} onChange={(e) => setRange(e.target.value as typeof range)}>
          {Object.entries(RANGES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <Tabs items={LEVELS} active={level} onChange={(item) => setLevel(item as Level)} />
        {campaign && level !== 'Campaigns' ? (
          <Chip onRemove={() => (setCampaign(null), setAdSet(null))}>Campaign: {campaign.name}</Chip>
        ) : null}
        {adSet && level === 'Ads' ? <Chip onRemove={() => setAdSet(null)}>Ad set: {adSet.name}</Chip> : null}
      </div>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <DataTable
        columns={['Off / On', level.replace(/s$/, ''), 'Delivery', THIRD[level], ...METRICS]}
        leftColumns={4}
        rows={tableRows}
        footer={['', `${visible.length} ${level.toLowerCase()}`, '', '', ...metricCells(totals, currency)]}
      />
      {loading ? <p className="mt-3 text-[13px] text-mute">Loading…</p> : null}
      {!loading && visible.length === 0 ? (
        <p className="mt-3 text-[13px] text-mute">{rows.length ? 'Nothing matches these filters.' : 'Nothing here yet. Create your first ad to see it listed.'}</p>
      ) : null}
      {cursor && !loading ? (
        <div className="mt-4">
          <Button onClick={() => void load(cursor)}>Load more</Button>
        </div>
      ) : null}
      <p className="mt-4 text-[12px] text-mute">
        Results come from each network, in its own time zone, and are read every few hours. Clicks are link clicks. Reach is left out
        because the same person is counted again on each day and network.
      </p>
    </>
  );
}
