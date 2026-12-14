'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { count, money, shortDate } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import { AdUnits } from '@/components/ad-units';
import { AutoAdsSettings } from '@/components/auto-ads-settings';
import { ReviewChecks, SiteJobs, StageSteps, jobText, useLatestJob } from '@/components/site-process';
import type { AutoAds, SiteReview, SiteStage } from '@/components/site-process';
import { SiteBlocks } from '@/components/site-blocks';
import { SiteExchange } from '@/components/site-exchange';
import type { SiteExchangeInfo } from '@/components/site-exchange';
import { NoAdsYet, SiteTraffic } from '@/components/site-traffic';
import { Banner, Button, DataTable, Field, PageHeader, Section, Select, Status, Tabs, TextInput } from '@/ui';
import { useUrlState } from '@/ui/url-state';

interface Site {
  id: string;
  name: string;
  domains: string[];
  /** What the site is about: ads that suit it are chosen, and some never show there. */
  category: string;
  siteKey: string;
  currency: string;
  status: 'pending' | 'approved' | 'rejected' | 'paused' | 'removing' | 'removed';
  /** Where the site is in its process, worked out by the API. */
  stage: SiteStage;
  verifiedAt: string | null;
  reviewReason: string | null;
  review: SiteReview | null;
  reviewedAt: string | null;
  approvedAt: string | null;
  /** Share of page views that get ads while ads start (0.5 → 1). */
  rampShare: number;
  decidedBy: 'system' | 'staff' | null;
  autoAds: AutoAds;
  createdAt: string;
  /** The one line for every page's <head>. */
  headCode: string;
  snippet: string;
  /** Outside buyers (the exchange): on or off, the name in sellers.json, the ads.txt check. */
  exchangeOn: boolean;
  exchangeShowName: boolean;
  adsTxtFoundAt: string | null;
  adsTxtCheckedAt: string | null;
  exchange: SiteExchangeInfo;
}
interface Month {
  month: string;
  amount: string;
  /** The part of amount from outside buyers. */
  exchange: string;
  currency: string;
  clicks: number;
  impressions: number;
  paid: boolean;
}

const STAGE: Record<SiteStage, { tone: 'ok' | 'warn' | 'danger' | 'idle'; text: string }> = {
  add_code: { tone: 'idle', text: 'Add the code' },
  reviewing: { tone: 'warn', text: 'Being reviewed' },
  not_yet: { tone: 'warn', text: 'Not yet' },
  refused: { tone: 'danger', text: 'Refused' },
  starting: { tone: 'ok', text: 'Ads starting' },
  showing: { tone: 'ok', text: 'Showing ads' },
  paused: { tone: 'danger', text: 'Paused' },
  removing: { tone: 'idle', text: 'Being removed' },
};
/** While these last, the page looks for news every 15 seconds. */
const BUSY: SiteStage[] = ['add_code', 'reviewing', 'removing'];
const TABS = ['Status', 'Auto ads', 'Traffic', 'Earnings', 'Outside buyers', 'Ad units', 'Blocked ads', 'History'];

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

function HeadCode({ site }: { site: Site }) {
  return (
    <div className="space-y-2">
      <pre className="overflow-x-auto rounded-md border border-line bg-soft p-3 text-[12px]">{site.headCode}</pre>
      <Copy text={site.headCode} label="Copy the code" />
    </div>
  );
}

/** Where the site is, and the one thing to do next. */
function StatusPanel(props: { site: Site; version: string; onChanged: () => void }) {
  const { accountId, canEdit } = useAccount();
  const { site } = props;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null);
  const check = useLatestJob(site.id, 'verify', props.version);
  const path = { params: { path: { accountId, siteId: site.id } } };
  const run = async (action: 'verify' | 'review') => {
    setBusy(true);
    setMessage(null);
    try {
      if (action === 'verify') await unwrap(api.POST('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}/verify', path));
      else await unwrap(api.POST('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}/review', path));
      setMessage({
        tone: 'ok',
        text: action === 'verify' ? 'Checking your home page now. This page updates on its own.' : 'The review is starting. This page updates on its own.',
      });
      props.onChanged();
    } catch (e) {
      setMessage({ tone: 'danger', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };
  const suggested =
    site.review?.suggestedCategory && site.review.suggestedCategory !== site.category && site.category !== 'other'
      ? site.review.suggestedCategory
      : null;
  const reviewAgain = canEdit ? (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="primary" size="sm" disabled={busy} onClick={() => void run('review')}>
        {busy ? 'Asking…' : 'Review again'}
      </Button>
      <span className="text-[12px] text-mute">After fixing the points above. You can ask once a day.</span>
    </div>
  ) : null;

  return (
    <div className="max-w-3xl space-y-3 text-[13px]">
      {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
      {site.stage === 'add_code' ? (
        <>
          <p>
            Put this one line inside <code>&lt;head&gt;</code> on every page of your website. Most site builders and themes
            have a header or custom code setting that adds it to all pages at once.
          </p>
          <HeadCode site={site} />
          {canEdit ? (
            <Button variant="primary" size="sm" disabled={busy} onClick={() => void run('verify')}>
              {busy ? 'Checking…' : 'Check now'}
            </Button>
          ) : null}
          {check ? <p className="text-[12px] text-mute">Last check: {jobText(check)}</p> : null}
          <p className="text-[12px] text-mute">
            Oyklane looks for the code on https://{site.domains[0]}/ for 3 days, and straight away when the code first
            runs on one of your pages. Then an automatic review reads your pages; nobody needs to approve it by hand.
          </p>
        </>
      ) : null}
      {site.stage === 'reviewing' ? (
        <p>
          The code is on your site. The automatic review is reading your pages, checking them against the rules and
          looking at your visits. It usually takes a few minutes.
        </p>
      ) : null}
      {site.stage === 'not_yet' ? (
        <>
          <Banner tone="info">Not yet: {site.reviewReason ?? 'see the checks below.'}</Banner>
          {site.review ? <ReviewChecks review={site.review} /> : null}
          {reviewAgain}
          <p className="text-[12px] text-mute">Oyklane also looks again on its own: every day for the first two weeks, then every week.</p>
        </>
      ) : null}
      {site.stage === 'refused' ? (
        <>
          <Banner tone="danger">Refused: {site.reviewReason ?? 'see the checks below.'}</Banner>
          {site.review ? <ReviewChecks review={site.review} /> : null}
          {reviewAgain}
        </>
      ) : null}
      {site.stage === 'starting' ? (
        <Banner tone="ok">
          Approved. Ads now show on {Math.round(site.rampShare * 100)}% of page views, and on all of them within 6 hours
          if visits look clean.
        </Banner>
      ) : null}
      {site.stage === 'showing' ? (
        <p>
          Ads show on your pages. Every day, invalid clicks, click rates and robot visits are checked; if something looks
          wrong, ads pause and start again once visits look clean.
        </p>
      ) : null}
      {site.stage === 'starting' || site.stage === 'showing' ? <NoAdsYet siteId={site.id} /> : null}
      {suggested ? (
        <p>
          Your pages look like <b>{categoryName(suggested)}</b>, but this website is set to <b>{categoryName(site.category)}</b>. Ads are
          chosen to suit what it is about, so change it below if that is wrong.
        </p>
      ) : null}
      {site.stage === 'paused' ? (
        <Banner tone="danger">
          {site.decidedBy === 'staff' ? 'Paused by Oyklane' : 'Paused'}: {site.reviewReason ?? 'see the history.'}
          {site.decidedBy === 'staff'
            ? ''
            : ' Ads stay off for at least 7 days, then start again if visits look clean.'}
        </Banner>
      ) : null}
      {site.stage === 'removing' ? <p>Removing this website. Ads have stopped; earnings and history are kept.</p> : null}
      {['starting', 'showing', 'paused'].includes(site.stage) ? (
        <>
          {site.review ? (
            <details>
              <summary className="cursor-pointer text-[12px] text-mute">
                What the review found {site.reviewedAt ? `(${shortDate(site.reviewedAt)})` : ''}
              </summary>
              <div className="mt-2">
                <ReviewChecks review={site.review} />
              </div>
            </details>
          ) : null}
          <details>
            <summary className="cursor-pointer text-[12px] text-mute">Your code (keep it in &lt;head&gt; on every page)</summary>
            <div className="mt-2">
              <HeadCode site={site} />
            </div>
          </details>
        </>
      ) : null}
      {['reviewing', 'not_yet', 'refused'].includes(site.stage) ? (
        <details>
          <summary className="cursor-pointer text-[12px] text-mute">Your code</summary>
          <div className="mt-2">
            <HeadCode site={site} />
          </div>
        </details>
      ) : null}
    </div>
  );
}

function Earnings({ site }: { site: Site }) {
  const { accountId } = useAccount();
  const [months, setMonths] = useState<Month[] | null>(null);
  useEffect(() => {
    unwrap<{ months: Month[] }>(
      api.GET('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}/earnings', { params: { path: { accountId, siteId: site.id } } }),
    )
      .then((r) => setMonths(r.months))
      .catch(() => setMonths([]));
  }, [accountId, site.id]);
  return (
    <div>
      <h3 className="mb-1 text-[13px] font-semibold">Earnings (60% of what Oyklane advertisers pay, 80% of what outside buyers pay)</h3>
      {months && months.length ? (
        <DataTable
          columns={['Month', 'Earned', 'From Oyklane ads', 'From outside buyers', 'Impressions', 'Clicks', 'Paid']}
          leftColumns={1}
          minWidth={620}
          rows={months.map((m) => [
            m.month,
            money(m.amount, m.currency),
            money((BigInt(m.amount) - BigInt(m.exchange ?? '0')).toString(), m.currency),
            money(m.exchange ?? '0', m.currency),
            count(m.impressions),
            count(m.clicks),
            m.paid ? 'Paid' : 'Not yet',
          ])}
        />
      ) : (
        <p className="text-[13px] text-mute">{months ? 'Nothing earned yet.' : 'Loading…'}</p>
      )}
      <p className="mt-1 text-[12px] text-mute">A month is paid 30 days after it ends. Added {shortDate(site.createdAt)}.</p>
    </div>
  );
}

function SiteCard(props: { site: Site; onChanged: () => void }) {
  const { accountId, canEdit } = useAccount();
  const { site } = props;
  const [tab, setTab] = useUrlState<string>(`tab-${site.siteKey}`, TABS[0]!, TABS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [name, setName] = useState(site.name);
  const [category, setCategory] = useState(site.category as Category);
  const path = { params: { path: { accountId, siteId: site.id } } };
  // Changes whenever the site does, so the panels below load their news again.
  const version = `${site.stage}:${site.verifiedAt}:${site.reviewedAt}:${site.rampShare}:${site.status}`;
  const { onChanged } = props;
  useEffect(() => {
    if (!BUSY.includes(site.stage)) return;
    const timer = setInterval(onChanged, 15_000);
    return () => clearInterval(timer);
  }, [site.stage, onChanged]);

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
  const remove = async () => {
    setBusy(true);
    try {
      await unwrap(api.DELETE('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}', path));
      setConfirming(false);
      props.onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const state = STAGE[site.stage];
  return (
    <Section
      title={site.name || site.domains[0] || 'Website'}
      hint={`${site.domains.join(', ')} · ${categoryName(site.category)} · ads in ${site.currency}`}
      actions={<Status tone={state.tone}>{state.text}</Status>}
    >
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <StageSteps stage={site.stage} />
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
      {site.stage === 'removing' ? (
        <StatusPanel site={site} version={version} onChanged={props.onChanged} />
      ) : (
        <>
          <Tabs items={TABS} active={tab} onChange={setTab} />
          <div className="pt-3">
            {tab === 'Status' ? <StatusPanel site={site} version={version} onChanged={props.onChanged} /> : null}
            {tab === 'Auto ads' ? <AutoAdsSettings key={version} siteId={site.id} value={site.autoAds} onSaved={props.onChanged} /> : null}
            {tab === 'Traffic' ? <SiteTraffic siteId={site.id} currency={site.currency} /> : null}
            {tab === 'Earnings' ? <Earnings site={site} /> : null}
            {tab === 'Outside buyers' ? <SiteExchange site={site} onChanged={props.onChanged} /> : null}
            {tab === 'Ad units' ? (
              <div className="space-y-2">
                <p className="text-[13px] text-mute">
                  Optional. Auto ads need no ad units; add one only to keep an ad in a fixed place, then put its code there.
                </p>
                <AdUnits siteId={site.id} currency={site.currency} />
                <details className="text-[12px]">
                  <summary className="cursor-pointer text-mute">Site-wide slots (older code, still works)</summary>
                  <pre className="mt-2 overflow-x-auto rounded-md border border-line bg-soft p-3 text-[12px] leading-relaxed">{site.snippet}</pre>
                  <div className="mt-2">
                    <Copy text={site.snippet} label="Copy the slot tag" />
                  </div>
                  <p className="mt-1 text-mute">Slots: sponsored_products (a row of product ads), search (above search results), banner (one wide ad).</p>
                </details>
              </div>
            ) : null}
            {tab === 'Blocked ads' ? <SiteBlocks siteId={site.id} categoryNames={CATEGORIES} /> : null}
            {tab === 'History' ? <SiteJobs siteId={site.id} version={version} /> : null}
          </div>
        </>
      )}
      {canEdit && site.stage !== 'removing' ? (
        <div className="mt-4 flex flex-wrap items-center gap-4">
          {!editing ? (
            <button type="button" className="cursor-pointer text-[12px] text-brand" onClick={() => setEditing(true)}>
              Change name or what it is about
            </button>
          ) : null}
          {confirming ? (
            <span className="flex flex-wrap items-center gap-2 text-[12px]">
              Ads stop at once; earnings and history are kept.
              <Button size="sm" className="text-danger" disabled={busy} onClick={() => void remove()}>
                {busy ? 'Removing…' : 'Yes, remove it'}
              </Button>
              <Button size="sm" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
            </span>
          ) : (
            <button type="button" className="cursor-pointer text-[12px] text-danger" onClick={() => setConfirming(true)}>
              Remove this website
            </button>
          )}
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
        <Section
          title="Add a website"
          hint="Then put one line of code in its <head>. Oyklane finds the code, reviews the site automatically, starts ads the same day and places them in the empty spaces of your pages."
        >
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
      {sites && !sites.length ? <p className="text-[13px] text-mute">No websites yet.</p> : null}
      {(sites ?? []).map((site) => (
        <SiteCard key={site.id} site={site} onChanged={load} />
      ))}
    </>
  );
}
