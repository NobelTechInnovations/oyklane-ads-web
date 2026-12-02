'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { count, money, shortDate } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import { AdUnits } from '@/components/ad-units';
import { SiteBlocks } from '@/components/site-blocks';
import { Banner, Button, DataTable, Field, PageHeader, Section, Select, Status, TextInput } from '@/ui';

interface Site {
  id: string;
  name: string;
  domains: string[];
  /** What the site is about: ads that suit it are chosen, and some never show there. */
  category: string;
  siteKey: string;
  currency: string;
  status: 'pending' | 'approved' | 'rejected' | 'paused';
  verifiedAt: string | null;
  reviewReason: string | null;
  createdAt: string;
  verifyTag: string;
  snippet: string;
}
interface Month {
  month: string;
  amount: string;
  currency: string;
  clicks: number;
  impressions: number;
  paid: boolean;
}

const STATE: Record<Site['status'], { tone: 'ok' | 'warn' | 'danger' | 'idle'; text: string }> = {
  pending: { tone: 'warn', text: 'Waiting for review' },
  approved: { tone: 'ok', text: 'Showing ads' },
  rejected: { tone: 'danger', text: 'Refused' },
  paused: { tone: 'idle', text: 'Paused by Oyklane' },
};

/** What a website is about. Ads that suit it are chosen first; food ads never show on a fashion site. */
const CATEGORIES = {
  fashion: 'Fashion',
  beauty: 'Beauty',
  jewellery: 'Jewellery',
  electronics: 'Electronics',
  home: 'Home',
  food: 'Food',
  health: 'Health',
  baby_kids: 'Baby and kids',
  sports: 'Sports',
  books_media: 'Books and media',
  travel: 'Travel',
  finance: 'Finance',
  education: 'Education',
  automotive: 'Automotive',
  services: 'Services',
  other: 'Something else',
} as const;
type Category = keyof typeof CATEGORIES;
const categoryName = (key: string) => CATEGORIES[key as Category] ?? key;

function CategorySelect(props: { id: string; value: Category; onChange: (value: Category) => void }) {
  return (
    <Select id={props.id} value={props.value} onChange={(e) => props.onChange(e.target.value as Category)}>
      {Object.entries(CATEGORIES).map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </Select>
  );
}

function Copy({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      onClick={() => {
        void navigator.clipboard.writeText(text).catch(() => undefined);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? 'Copied' : label}
    </Button>
  );
}

function SiteCard(props: { site: Site; onChanged: () => void }) {
  const { accountId, canEdit } = useAccount();
  const { site } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [months, setMonths] = useState<Month[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(site.name);
  const [category, setCategory] = useState(site.category as Category);
  const path = { params: { path: { accountId, siteId: site.id } } };
  const saveDetails = async () => {
    setBusy(true);
    setError('');
    try {
      await unwrap(api.PATCH('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}', { ...path, body: { name, category } }));
      setEditing(false);
      props.onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    unwrap<{ months: Month[] }>(api.GET('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}/earnings', path))
      .then((r) => setMonths(r.months))
      .catch(() => setMonths([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, site.id]);
  const verify = async () => {
    setBusy(true);
    setError('');
    try {
      await unwrap(api.POST('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}/verify', path));
      props.onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await unwrap(api.DELETE('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}', path));
      props.onChanged();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  const state = site.verifiedAt ? STATE[site.status] : { tone: 'idle' as const, text: 'Prove the site is yours' };
  return (
    <Section
      title={site.name}
      hint={`${site.domains.join(', ')} · ${categoryName(site.category)} · ads in ${site.currency}`}
      actions={<Status tone={state.tone}>{state.text}</Status>}
    >
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {site.status === 'rejected' && site.reviewReason ? <Banner tone="danger">Refused: {site.reviewReason}</Banner> : null}
      {editing ? (
        <div className="mb-3 grid max-w-2xl gap-3 rounded-md border border-line bg-soft p-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="Name" htmlFor={`name-${site.id}`}>
            <TextInput id={`name-${site.id}`} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="What it is about" htmlFor={`category-${site.id}`}>
            <CategorySelect id={`category-${site.id}`} value={category} onChange={setCategory} />
          </Field>
          <div className="mb-3 flex gap-2">
            <Button variant="primary" size="sm" disabled={busy} onClick={() => void saveDetails()}>
              Save
            </Button>
            <Button size="sm" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
      {!site.verifiedAt ? (
        <div className="space-y-2">
          <p className="text-[13px]">1. Put this tag inside &lt;head&gt; on your home page (https://{site.domains[0]}/):</p>
          <pre className="overflow-x-auto rounded-md border border-line bg-soft p-3 text-[12px]">{site.verifyTag}</pre>
          <div className="flex gap-2">
            <Copy text={site.verifyTag} label="Copy the tag" />
            {canEdit ? (
              <Button variant="primary" size="sm" disabled={busy} onClick={() => void verify()}>
                {busy ? 'Checking…' : '2. Check it'}
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-[13px]">
            {site.status === 'approved'
              ? 'Add an ad unit for each place on your pages where ads should show, then put its code there. Ads are labelled “Sponsored”.'
              : 'Oyklane checks new websites, usually within a working day. You can add ad units and their code now; ads start once approved.'}
          </p>
          <AdUnits siteId={site.id} currency={site.currency} />
          <SiteBlocks siteId={site.id} categoryNames={CATEGORIES} />
          <details className="text-[12px]">
            <summary className="cursor-pointer text-mute">Site-wide slots (older code, still works)</summary>
            <pre className="mt-2 overflow-x-auto rounded-md border border-line bg-soft p-3 text-[12px] leading-relaxed">{site.snippet}</pre>
            <div className="mt-2">
              <Copy text={site.snippet} label="Copy the slot tag" />
            </div>
            <p className="mt-1 text-mute">Slots: sponsored_products (a row of product ads), search (above search results), banner (one wide ad).</p>
          </details>
        </div>
      )}
      <div className="mt-4">
        <h3 className="mb-1 text-[13px] font-semibold">Earnings (60% of what advertisers pay)</h3>
        {months && months.length ? (
          <DataTable
            columns={['Month', 'Earned', 'Impressions', 'Clicks', 'Paid']}
            leftColumns={1}
            minWidth={420}
            rows={months.map((m) => [m.month, money(m.amount, m.currency), count(m.impressions), count(m.clicks), m.paid ? 'Paid' : 'Not yet'])}
          />
        ) : (
          <p className="text-[13px] text-mute">{months ? 'Nothing earned yet.' : 'Loading…'}</p>
        )}
        <p className="mt-1 text-[12px] text-mute">A month is paid 30 days after it ends. Added {shortDate(site.createdAt)}.</p>
      </div>
      {canEdit ? (
        <div className="mt-3 flex gap-4">
          {!editing ? (
            <button type="button" className="cursor-pointer text-[12px] text-brand" onClick={() => setEditing(true)}>
              Change name or what it is about
            </button>
          ) : null}
          <button type="button" className="cursor-pointer text-[12px] text-danger" disabled={busy} onClick={() => void remove()}>
            Remove this website
          </button>
        </div>
      ) : null}
    </Section>
  );
}

/** Earn: show Oyklane ads on your own website and earn 60% of what advertisers pay. */
export default function EarnPage() {
  const { accountId, canEdit } = useAccount();
  const [sites, setSites] = useState<Site[] | null>(null);
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [category, setCategory] = useState<Category>('other');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const load = useCallback(() => {
    unwrap<{ items: Site[] }>(api.GET('/v1/ad-accounts/{accountId}/publisher/sites', { params: { path: { accountId } } }))
      .then((r) => setSites(r.items))
      .catch((e) => setError(errorText(e)));
  }, [accountId]);
  useEffect(load, [load]);
  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await unwrap(api.POST('/v1/ad-accounts/{accountId}/publisher/sites', { params: { path: { accountId } }, body: { name, domain, category } }));
      setName('');
      setDomain('');
      setCategory('other');
      load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <>
      <PageHeader title="Earn from your website" subtitle="Show ads from Oyklane advertisers on your own website and earn 60% of what they pay." />
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {canEdit ? (
        <Section title="Add a website" hint="You prove it is yours with a tag on its home page; Oyklane then checks it before ads show.">
          <form onSubmit={add} className="grid max-w-3xl gap-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
            <Field label="Name" htmlFor="site-name">
              <TextInput id="site-name" value={name} maxLength={100} placeholder="My blog" onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Website address" htmlFor="site-domain">
              <TextInput id="site-domain" value={domain} placeholder="blog.example.com" onChange={(e) => setDomain(e.target.value)} />
            </Field>
            <Field label="What it is about" htmlFor="site-category">
              <CategorySelect id="site-category" value={category} onChange={setCategory} />
            </Field>
            <Button type="submit" variant="primary" disabled={saving || !domain.trim()}>
              {saving ? 'Adding…' : 'Add website'}
            </Button>
          </form>
        </Section>
      ) : null}
      {sites === null ? <p className="text-[13px] text-mute">Loading…</p> : null}
      {(sites ?? []).map((site) => (
        <SiteCard key={site.id} site={site} onChanged={load} />
      ))}
    </>
  );
}
