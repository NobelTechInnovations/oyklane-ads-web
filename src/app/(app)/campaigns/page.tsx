'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { useConnections } from '@/api/connections';
import { count, dayString, microsToInput, money, percent, toMicros } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import type { Ad, AdSet, Campaign, ConfiguredStatus, ImportedItem, InsightNumbers, Insights, Page } from '@/api/types';
import { Delivery } from '@/components/delivery';
import { Banner, Button, Chip, DataTable, Field, Modal, PageHeader, Select, Status, Tabs, TextInput, Toggle } from '@/ui';
import { useUrlState, writeUrl } from '@/ui/url-state';

type Level = 'Campaigns' | 'Ad sets' | 'Ads';
type Row = Campaign | AdSet | Ad;
const LEVELS: Level[] = ['Campaigns', 'Ad sets', 'Ads'];
const PARENTS = ['campaign', 'adSet', 'theirCampaign', 'theirAdSet'] as const;
const METRICS = ['Impressions', 'Clicks', 'CTR', 'CPC', 'Purchases', 'ROAS', 'Spent'];
const INSIGHT_LEVEL = { Campaigns: 'campaign', 'Ad sets': 'ad_set', Ads: 'ad' } as const;
const RANGES = { '1': 'Today', '7': 'Last 7 days', '30': 'Last 30 days', '90': 'Last 90 days' } as const;
const NETWORK_NAMES: Record<string, string> = { meta: 'Meta', google: 'Google' };

/** The metric cells, or dashes where a network has reported nothing yet. */
function metricCells(n: InsightNumbers | undefined, currency: string | null) {
  if (!n) return METRICS.map(() => '—');
  return [
    count(n.impressions),
    count(n.clicks),
    percent(n.ctr),
    money(n.cpc, currency),
    count(n.conversions),
    n.roas === null ? '—' : n.roas.toFixed(2),
    money(n.spend, currency),
  ];
}

/** Totals of several rows, with the rates worked out again from the sums. */
function sum(rows: InsightNumbers[]): InsightNumbers | undefined {
  if (rows.length === 0) return undefined;
  const spend = rows.reduce((t, r) => t + BigInt(r.spend), BigInt(0));
  const value = rows.reduce((t, r) => t + BigInt(r.conversionValue), BigInt(0));
  const impressions = rows.reduce((t, r) => t + r.impressions, 0);
  const clicks = rows.reduce((t, r) => t + r.clicks, 0);
  const conversions = rows.reduce((t, r) => t + r.conversions, 0);
  return {
    spend: spend.toString(),
    impressions,
    clicks,
    ctr: impressions > 0 ? (clicks / impressions) * 100 : null,
    cpc: clicks > 0 ? (spend / BigInt(clicks)).toString() : null,
    cpm: impressions > 0 ? ((spend * BigInt(1000)) / BigInt(impressions)).toString() : null,
    conversions,
    conversionValue: value.toString(),
    roas: spend > BigInt(0) ? Number(value) / Number(spend) : null,
    cpa: conversions > 0 ? (spend / BigInt(Math.round(conversions))).toString() : null,
  };
}
const THIRD: Record<Level, string> = { Campaigns: 'Goal', 'Ad sets': 'Budget', Ads: 'Version' };
const GOALS = { sales: 'Sales', traffic: 'Website visits', leads: 'Leads', awareness: 'Awareness' };
const PATHS = {
  Campaigns: '/v1/ad-accounts/{accountId}/campaigns',
  'Ad sets': '/v1/ad-accounts/{accountId}/ad-sets',
  Ads: '/v1/ad-accounts/{accountId}/ads',
} as const;

/** The network's own words: "OUTCOME_SALES" → "Sales", "ADSET_PAUSED" → "Adset paused". */
const words = (value: string | null) =>
  value
    ? value
        .replace(/^OUTCOME_/, '')
        .toLowerCase()
        .replace(/_/g, ' ')
        .replace(/^\w/, (c) => c.toUpperCase())
    : '—';

function NetworkState({ item }: { item: ImportedItem }) {
  const s = item.networkStatus;
  const tone = s === 'ACTIVE' ? 'ok' : s === 'DISAPPROVED' || s === 'WITH_ISSUES' ? 'danger' : s.includes('REVIEW') ? 'warn' : 'idle';
  return (
    <div className="text-left">
      <Status tone={tone}>{words(s)}</Status>
      {item.details.review ? <div className="text-[13px] text-mute">{item.details.review}</div> : null}
    </div>
  );
}

/** "Change budget" for something made in the network. */
function BudgetModal(props: { item: ImportedItem; currency: string | null; onClose: () => void; onSaved: (item: ImportedItem) => void }) {
  const { accountId } = useAccount();
  const [value, setValue] = useState(microsToInput(props.item.budget?.amount ?? null));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    const budget = toMicros(value);
    if (!budget) return setError('Enter an amount, like 500 or 499.50.');
    setSaving(true);
    try {
      const updated = await unwrap<ImportedItem>(
        api.PATCH('/v1/ad-accounts/{accountId}/imported/{networkKey}/{externalId}', {
          params: { path: { accountId, networkKey: props.item.networkKey, externalId: props.item.externalId } },
          body: { budget },
        }),
      );
      props.onSaved(updated);
    } catch (caught) {
      setError(errorText(caught));
      setSaving(false);
    }
  };
  return (
    <Modal
      title="Change budget"
      onClose={props.onClose}
      footer={
        <>
          <Button onClick={props.onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => void save()} disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      <Field
        label={`${props.item.budget?.type === 'lifetime' ? 'Total' : 'Daily'} budget${props.currency ? ` (${props.currency})` : ''}`}
        htmlFor="imported-budget"
        hint={`Sent to ${NETWORK_NAMES[props.item.networkKey] ?? props.item.networkKey} straight away. It bills you directly.`}
      >
        <TextInput id="imported-budget" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
      </Field>
      {error ? <Banner tone="danger">{error}</Banner> : null}
    </Modal>
  );
}

export default function CampaignsPage() {
  const { accountId, canEdit } = useAccount();
  const { items: connections } = useConnections();
  const [level, setLevel] = useUrlState<Level>('level', 'Campaigns', LEVELS);
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [adSet, setAdSet] = useState<AdSet | null>(null);
  // Drilling into something made in the network.
  const [importedCampaign, setImportedCampaign] = useState<ImportedItem | null>(null);
  const [importedAdSet, setImportedAdSet] = useState<ImportedItem | null>(null);
  // The campaign or ad set opened is in the address too: after a refresh it is read again first.
  const params = useSearchParams();
  const [opened] = useState(() => PARENTS.map((name) => params.get(name)));
  const [restoring, setRestoring] = useState(() => opened.some(Boolean));
  useEffect(() => {
    const [ours, ourSet, theirs, theirSet] = opened;
    if (!opened.some(Boolean)) return;
    const one = <T,>(path: string, id: string | null | undefined) =>
      id ? unwrap<T>(api.GET(path as never, { params: { path: { accountId, id } } } as never)).catch(() => null) : null;
    const item = (kind: 'campaign' | 'ad_set', id: string | null | undefined) =>
      id
        ? unwrap<{ items: ImportedItem[] }>(api.GET('/v1/ad-accounts/{accountId}/imported', { params: { path: { accountId }, query: { kind } } }))
            .then((r) => r.items.find((i) => i.externalId === id) ?? null)
            .catch(() => null)
        : null;
    void Promise.all([
      one<Campaign>('/v1/ad-accounts/{accountId}/campaigns/{id}', ours),
      one<AdSet>('/v1/ad-accounts/{accountId}/ad-sets/{id}', ourSet),
      item('campaign', theirs),
      item('ad_set', theirSet),
    ]).then(([a, b, c, d]) => {
      setCampaign(a);
      setAdSet(b);
      setImportedCampaign(c);
      setImportedAdSet(d);
      setRestoring(false);
    });
  }, [accountId, opened]);
  useEffect(() => {
    if (restoring) return;
    writeUrl({
      campaign: campaign?.id ?? null,
      adSet: adSet?.id ?? null,
      theirCampaign: importedCampaign?.externalId ?? null,
      theirAdSet: importedAdSet?.externalId ?? null,
    });
  }, [restoring, campaign, adSet, importedCampaign, importedAdSet]);
  // Rows remember the tab they were loaded for, so a tab switch never shows them under other columns.
  const [loaded, setLoaded] = useState<{ level: Level; rows: Row[] }>({ level: 'Campaigns', rows: [] });
  const [imported, setImported] = useState<{ level: Level; rows: ImportedItem[] }>({ level: 'Campaigns', rows: [] });
  const withinImported = (level === 'Ad sets' && importedCampaign) || (level === 'Ads' && (importedAdSet || importedCampaign));
  const withinOurs = (level === 'Ad sets' && campaign) || (level === 'Ads' && (adSet || campaign));
  const rows = loaded.level === level && !withinImported ? loaded.rows : [];
  const importedRows = imported.level === level && !withinOurs ? imported.rows : [];
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [show, setShow] = useUrlState<'all' | 'active' | 'off' | 'draft'>('show', 'all', ['all', 'active', 'off', 'draft']);
  const [range, setRange] = useUrlState<keyof typeof RANGES>('days', '7', Object.keys(RANGES) as (keyof typeof RANGES)[]);
  const [insights, setInsights] = useState<Insights | null>(null);
  const [budgetFor, setBudgetFor] = useState<ImportedItem | null>(null);
  const importing = (connections ?? []).filter((c) => c.ready && c.via !== 'built_in');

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
      const parentId = level === 'Ad sets' ? importedCampaign?.externalId : level === 'Ads' ? importedAdSet?.externalId : undefined;
      try {
        const [page, theirs] = await Promise.all([
          unwrap<Page<Row>>(api.GET(PATHS[level], { params: { path: { accountId }, query } } as never)),
          more
            ? Promise.resolve(null)
            : unwrap<{ items: ImportedItem[] }>(
                api.GET('/v1/ad-accounts/{accountId}/imported', {
                  params: { path: { accountId }, query: { kind: INSIGHT_LEVEL[level], ...(parentId ? { parentId } : {}) } },
                }),
              ).catch(() => ({ items: [] })),
        ]);
        setLoaded((existing) => ({
          level,
          rows: more && existing.level === level ? [...existing.rows, ...page.items] : page.items,
        }));
        if (theirs) {
          // An imported ad set's ads only, when drilled in from an imported campaign.
          const items = level === 'Ads' && !importedAdSet && importedCampaign ? theirs.items.filter((i) => i.campaignId === importedCampaign.externalId) : theirs.items;
          setImported({ level, rows: items });
        }
        setCursor(page.nextCursor);
      } catch (caught) {
        setError(errorText(caught));
      } finally {
        setLoading(false);
      }
    },
    [accountId, level, campaign, adSet, importedCampaign, importedAdSet],
  );
  useEffect(() => {
    if (!restoring) void load(null);
  }, [load, restoring]);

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
  const replaceImported = (updated: ImportedItem) =>
    setImported((existing) => ({ ...existing, rows: existing.rows.map((r) => (r.externalId === updated.externalId ? updated : r)) }));
  const setImportedStatus = async (item: ImportedItem, status: 'active' | 'paused') => {
    setError('');
    try {
      replaceImported(
        await unwrap<ImportedItem>(
          api.PATCH('/v1/ad-accounts/{accountId}/imported/{networkKey}/{externalId}', {
            params: { path: { accountId, networkKey: item.networkKey, externalId: item.externalId } },
            body: { status },
          }),
        ),
      );
    } catch (caught) {
      setError(errorText(caught));
    }
  };
  const refresh = async () => {
    setError('');
    try {
      for (const c of importing) {
        await unwrap(api.POST('/v1/ad-accounts/{accountId}/imported/{networkKey}/refresh', { params: { path: { accountId, networkKey: c.networkKey } } }));
      }
      setNotice(`Updating from ${importing.map((c) => NETWORK_NAMES[c.networkKey] ?? c.name).join(' and ')}. This takes about a minute.`);
    } catch (caught) {
      setError(errorText(caught));
    }
  };

  const clearParents = () => {
    setCampaign(null);
    setAdSet(null);
    setImportedCampaign(null);
    setImportedAdSet(null);
  };
  const open = (row: Row) => {
    if (level === 'Campaigns') {
      clearParents();
      setCampaign(row as Campaign);
      setLevel('Ad sets');
    } else if (level === 'Ad sets') {
      setAdSet(row as AdSet);
      setLevel('Ads');
    }
  };
  const openImported = (item: ImportedItem) => {
    if (item.kind === 'campaign') {
      clearParents();
      setImportedCampaign(item);
      setLevel('Ad sets');
    } else if (item.kind === 'ad_set') {
      setImportedAdSet(item);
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
      return `${money(set.budget, currency)} ${set.budgetType === 'daily' ? 'daily' : 'total'}`;
    }
    const ad = row as Ad;
    return `v${ad.current.number} · ${ad.current.reviewState.replace('_', ' ')}`;
  };
  const importedThird = (item: ImportedItem) => {
    if (item.budget) return `${money(item.budget.amount, currency)} ${item.budget.type === 'daily' ? 'daily' : 'total'}`;
    if (item.kind === 'campaign') return words(item.objective);
    if (item.kind === 'ad_set') return 'Campaign budget';
    return item.details.headline ?? '—';
  };

  const matches = (name: string, status: string) => {
    if (search && !name.toLowerCase().includes(search.trim().toLowerCase())) return false;
    if (show === 'active') return status === 'active';
    if (show === 'off') return status === 'paused';
    if (show === 'draft') return status === 'draft';
    return status !== 'archived';
  };
  const visible = rows.filter((row) => matches(row.name, row.status));
  const visibleImported = importedRows.filter((item) => matches(item.name, item.status));
  const tableRows = [
    ...visible.map((row) => [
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
    ]),
    ...visibleImported.map((item) => [
      <Toggle
        key="on"
        label={`Turn ${item.name} on or off`}
        checked={item.status === 'active'}
        disabled={!canEdit || item.status === 'archived'}
        onChange={(on) => void setImportedStatus(item, on ? 'active' : 'paused')}
      />,
      <div key="name" className="flex items-start gap-2 text-left">
        {item.kind === 'ad' && item.details.thumbnailUrl ? (
          <img src={item.details.thumbnailUrl} alt="" className="h-9 w-9 flex-none rounded border border-line object-cover" />
        ) : null}
        <div>
          {item.kind === 'ad' ? (
            <span className="font-medium">{item.name}</span>
          ) : (
            <button type="button" onClick={() => openImported(item)} className="cursor-pointer text-left font-semibold text-brand hover:underline">
              {item.name}
            </button>
          )}
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <span className="rounded border border-line bg-soft px-1.5 text-mute">Made in {NETWORK_NAMES[item.madeIn] ?? item.madeIn}</span>
            {canEdit && item.budget && item.status !== 'archived' ? (
              <button type="button" onClick={() => setBudgetFor(item)} className="cursor-pointer text-mute hover:text-brand">
                Change budget
              </button>
            ) : null}
          </div>
          {item.kind === 'ad_set' && item.details.audience ? <div className="text-[12px] text-mute">{item.details.audience}</div> : null}
        </div>
      </div>,
      <NetworkState key="delivery" item={item} />,
      importedThird(item),
      ...metricCells(numbersOf(item.externalId), currency),
    ]),
  ];
  const ids = [...visible.map((r) => r.id), ...visibleImported.map((i) => i.externalId)];
  const totals = sum(ids.map(numbersOf).filter((n): n is NonNullable<typeof n> => Boolean(n)));
  const parentChip = campaign ?? importedCampaign;
  const adSetChip = adSet ?? importedAdSet;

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
        {importing.length ? <Button onClick={() => void refresh()}>Refresh from {importing.map((c) => NETWORK_NAMES[c.networkKey] ?? c.name).join(' and ')}</Button> : null}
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
        {parentChip && level !== 'Campaigns' ? <Chip onRemove={clearParents}>Campaign: {parentChip.name}</Chip> : null}
        {adSetChip && level === 'Ads' ? (
          <Chip
            onRemove={() => {
              setAdSet(null);
              setImportedAdSet(null);
            }}
          >
            Ad set: {adSetChip.name}
          </Chip>
        ) : null}
      </div>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {notice ? <Banner tone="info">{notice}</Banner> : null}
      <DataTable
        columns={['Off / On', level.replace(/s$/, ''), 'Delivery', THIRD[level], ...METRICS]}
        leftColumns={4}
        rows={tableRows}
        footer={['', `${tableRows.length} ${level.toLowerCase()}`, '', '', ...metricCells(totals, currency)]}
      />
      {loading ? <p className="mt-3 text-[13px] text-mute">Loading…</p> : null}
      {!loading && tableRows.length === 0 ? (
        <p className="mt-3 text-[13px] text-mute">
          {rows.length || importedRows.length ? 'Nothing matches these filters.' : 'Nothing here yet. Create your first ad to see it listed.'}
        </p>
      ) : null}
      {cursor && !loading ? (
        <div className="mt-4">
          <Button onClick={() => void load(cursor)}>Load more</Button>
        </div>
      ) : null}
      <p className="mt-4 text-[12px] text-mute">
        Results come from each network, in its own time zone, and are read every few hours. Clicks are link clicks; purchases and ROAS
        are as the network counts them. Reach is left out because the same person is counted again on each day and network. Things made
        in Meta can be switched on or off and given a new budget here; change everything else in Meta Ads Manager.
      </p>
      {budgetFor ? (
        <BudgetModal
          item={budgetFor}
          currency={currency}
          onClose={() => setBudgetFor(null)}
          onSaved={(updated) => {
            replaceImported(updated);
            setBudgetFor(null);
          }}
        />
      ) : null}
    </>
  );
}
