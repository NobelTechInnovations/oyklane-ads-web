'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useAccount, useCurrency } from '@/api/account';
import { assetUrl } from '@/api/assets';
import { api } from '@/api/client';
import { fromLocalInput, microsToInput, money, shortDate, toLocalInput, toMicros } from '@/api/format';
import { ApiError, errorText, unwrap } from '@/api/request';
import type { Ad, AdSet, Asset, AssetIssue, CallToAction, Campaign, Connection, Location, Network, Objective, PurchaseSource } from '@/api/types';
import { AdPreview, CTA_LABELS } from '@/components/ad-preview';
import { AiWriter } from '@/components/ai-writer';
import { Delivery } from '@/components/delivery';
import { browserCountry, LocationPicker } from '@/components/location-picker';
import { MediaPicker } from '@/components/media-picker';
import { PolicyCheck } from '@/components/policy-check';
import { StoreProductPicker } from '@/components/store-products';
import { Banner, Button, Field, Modal, RadioOption, Section, Select, Status, TextArea, TextInput, Toggle } from '@/ui';

const STEPS = ['Campaign', 'Ad set', 'Ad'] as const;
const GOALS: { value: Objective; title: string; hint: string }[] = [
  { value: 'sales', title: 'Make a purchase', hint: 'Best for driving sales' },
  { value: 'traffic', title: 'Visit your website', hint: 'Best for getting people to your store' },
  { value: 'leads', title: 'Message you', hint: 'Best for WhatsApp and Instagram chats that bring leads' },
  { value: 'awareness', title: 'See your brand', hint: 'Best for awareness' },
];
const LANGUAGES = [
  ['en', 'English'],
  ['hi', 'Hindi'],
  ['bn', 'Bengali'],
  ['ta', 'Tamil'],
  ['te', 'Telugu'],
  ['mr', 'Marathi'],
  ['gu', 'Gujarati'],
  ['kn', 'Kannada'],
  ['ml', 'Malayalam'],
  ['pa', 'Punjabi'],
] as const;
const BIDS = {
  auto: 'Automatic (recommended)',
  cpc_cap: 'Cost per click limit',
  cpm: 'Cost per 1,000 impressions',
  target_cpa: 'Target cost per result',
  target_roas: 'Target return on ad spend',
} as const;

/** Target return: "400" (%) is a ratio of 4, kept in millionths: "4000000". */
const roasToMicros = (percent: string) => {
  const n = Number(percent.trim().replace('%', ''));
  return Number.isFinite(n) && n > 0 ? String(Math.round(n * 10_000)) : null;
};
const microsToRoas = (micros: string | null) => (micros ? String(Math.round(Number(micros) / 10_000)) : '');
const AGES = Array.from({ length: 53 }, (_, i) => i + 13);

interface Ids {
  campaign: string | null;
  adSet: string | null;
  ad: string | null;
}
interface AdSetForm {
  name: string;
  networks: string[];
  /** Each network's share of the budget in percent; null is the automatic split. */
  split: Record<string, number> | null;
  /** The automatic split's current shares, as last set by Oyklane (read only). */
  autoSplit?: Record<string, number> | null;
  budgetType: AdSet['budgetType'];
  budget: string;
  startsAt: string;
  endsAt: string;
  locations: Location[];
  ageMin: number;
  ageMax: number;
  gender: AdSet['audience']['gender'];
  languages: string[];
  /** Amazon search keywords, one per line. */
  keywords: string;
  /** Saved Meta audiences (customer lists, lookalikes) to reach. */
  customAudiences: { networkKey: string; id: string; name: string }[];
  bidStrategy: AdSet['bidStrategy'];
  bidAmount: string;
  /** Meta's minimum return: where Meta counts purchases (a Pixel, or a catalog's product set). */
  purchaseKind: PurchaseSource['kind'];
  pixelId: string;
  catalogId: string;
  productSetId: string;
}
interface AdForm {
  name: string;
  primaryText: string;
  headlines: string[];
  description: string;
  cta: CallToAction;
  destinationUrl: string;
  /** Amazon products, one SKU or ASIN per line. */
  products: string;
}

/** "B0…" 10-character codes are ASINs; anything else is the seller's SKU. */
const toProducts = (text: string) =>
  text
    .split(/[\n,]+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 50)
    .map((code) => (/^B0[A-Z0-9]{8}$/i.test(code) ? { asin: code.toUpperCase() } : { sku: code.slice(0, 40) }));
const toLines = (list: string[] | undefined) => (list ?? []).join('\n');

const NEW_AD_SET: AdSetForm = {
  name: 'Ad set 1',
  networks: [],
  split: null,
  budgetType: 'daily',
  budget: '',
  startsAt: '',
  endsAt: '',
  // A new ad set starts in the visitor's own country, from the browser (set after the page loads).
  locations: [],
  ageMin: 18,
  ageMax: 65,
  gender: 'all',
  languages: [],
  keywords: '',
  customAudiences: [],
  bidStrategy: 'auto',
  bidAmount: '',
  purchaseKind: 'pixel',
  pixelId: '',
  catalogId: '',
  productSetId: '',
};
const NEW_AD: AdForm = { name: 'Ad 1', primaryText: '', headlines: [''], description: '', cta: 'shop_now', destinationUrl: '', products: '' };
const goalName = (objective: Objective) => GOALS.find((g) => g.value === objective)!.title + ' campaign';

const adSetForm = (s: AdSet): AdSetForm => ({
  name: s.name,
  networks: s.networks.map((n) => n.key),
  split: s.networks.every((n) => n.budgetPercent !== null)
    ? Object.fromEntries(s.networks.map((n) => [n.key, n.budgetPercent!]))
    : null,
  budgetType: s.budgetType,
  budget: microsToInput(s.budget),
  startsAt: toLocalInput(s.startsAt),
  endsAt: toLocalInput(s.endsAt),
  locations: s.audience.locations,
  ageMin: s.audience.ageMin,
  ageMax: s.audience.ageMax,
  gender: s.audience.gender,
  languages: s.audience.languages,
  keywords: toLines(s.audience.keywords),
  customAudiences: s.audience.customAudiences ?? [],
  bidStrategy: s.bidStrategy,
  bidAmount: s.bidStrategy === 'target_roas' ? microsToRoas(s.bidAmount) : microsToInput(s.bidAmount),
  purchaseKind: s.purchaseSource?.kind ?? 'pixel',
  pixelId: s.purchaseSource?.kind === 'pixel' ? s.purchaseSource.pixelId : '',
  catalogId: s.purchaseSource?.kind === 'catalog' ? s.purchaseSource.catalogId : '',
  productSetId: s.purchaseSource?.kind === 'catalog' ? s.purchaseSource.productSetId : '',
});

/** A target return on Meta is Meta's minimum return, which needs a purchase source. */
const metaReturn = (form: AdSetForm) => form.bidStrategy === 'target_roas' && form.networks.includes('meta');
function purchaseSource(form: AdSetForm): PurchaseSource | null {
  if (!metaReturn(form)) return null;
  if (form.purchaseKind === 'pixel') return form.pixelId.trim() ? { kind: 'pixel', pixelId: form.pixelId.trim() } : null;
  return form.catalogId.trim() && form.productSetId
    ? { kind: 'catalog', catalogId: form.catalogId.trim(), productSetId: form.productSetId }
    : null;
}
const adForm = (a: Ad): AdForm => ({
  name: a.name,
  primaryText: a.current.primaryText,
  headlines: a.current.headlines.length ? a.current.headlines : [''],
  description: a.current.description,
  cta: a.current.cta,
  destinationUrl: a.current.destinationUrl,
  products: toLines((a.current.products ?? []).map((p) => p.asin ?? p.sku ?? '')),
});

/** The part of the budget a network gets: its own share, else the automatic one, else even. */
function networkBudget(form: AdSetForm, key: string): number {
  const budget = Number(toMicros(form.budget) ?? 0);
  if (!form.networks.includes(key)) return 0;
  const share = form.split?.[key] ?? form.autoSplit?.[key] ?? 100 / form.networks.length;
  return (budget * share) / 100;
}

/**
 * Edits after which a network's delivery learns again (Meta's "learning phase"): a budget change
 * of more than 20%, a new audience, bid or ad. Sellers rarely know, and results dip for a week.
 */
function learningResets(before: AdSetForm, after: AdSetForm, adChanged: boolean, key: string): string[] {
  const out: string[] = [];
  const was = networkBudget(before, key);
  const now = networkBudget(after, key);
  if (before.budgetType !== after.budgetType) out.push('the budget type changes');
  else if (was > 0 && now > 0 && Math.abs(now / was - 1) > 0.2)
    out.push(`its budget ${now > was ? 'rises' : 'falls'} by ${Math.round(Math.abs(now / was - 1) * 100)}%`);
  const audience = (f: AdSetForm) =>
    JSON.stringify([
      f.locations.map((l) => `${l.type}:${l.value}`).sort(),
      f.ageMin,
      f.ageMax,
      f.gender,
      [...f.languages].sort(),
      f.customAudiences.map((a) => a.id).sort(),
    ]);
  if (audience(before) !== audience(after)) out.push('the audience changes');
  if (
    before.bidStrategy !== after.bidStrategy ||
    before.bidAmount !== after.bidAmount ||
    JSON.stringify(purchaseSource(before)) !== JSON.stringify(purchaseSource(after))
  )
    out.push('the bid changes');
  if (adChanged) out.push('the ad changes');
  return out;
}

const listWords = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : (items[0] ?? ''));

function smallest(networks: Network[], key: 'maxMedia' | 'maxHeadlines' | 'headlineMaxLength' | 'primaryTextMaxLength' | 'descriptionMaxLength', fallback: number) {
  return networks.reduce((least, n) => Math.min(least, n[key]), fallback);
}

export default function CreatePage() {
  return (
    <Suspense fallback={<p className="text-mute">Loading…</p>}>
      <CreateFlow />
    </Suspense>
  );
}

function CreateFlow() {
  const router = useRouter();
  const params = useSearchParams();
  const { accountId, organisationName, canEdit } = useAccount();
  const [step, setStep] = useState(() => Math.min(2, Number(params.get('step')) || 0));
  const [ids, setIds] = useState<Ids>({ campaign: params.get('campaign'), adSet: params.get('adSet'), ad: params.get('ad') });
  const [campaign, setCampaign] = useState({ name: goalName('sales'), objective: 'sales' as Objective });
  const [adSet, setAdSet] = useState<AdSetForm>(NEW_AD_SET);
  const [ad, setAd] = useState<AdForm>(NEW_AD);
  const [media, setMedia] = useState<Asset[]>([]);
  const [catalog, setCatalog] = useState<Network[]>([]);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [profileReady, setProfileReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [problems, setProblems] = useState<string[]>([]);
  const [loadedAd, setLoadedAd] = useState<Ad | null>(null);
  const [loadedSet, setLoadedSet] = useState<AdSetForm | null>(null);
  const [notice, setNotice] = useState('');
  const [picking, setPicking] = useState(false);
  const [editingExisting] = useState(() => Boolean(params.get('campaign') || params.get('adSet') || params.get('ad')));
  const currency = useCurrency();
  const [newAdSet] = useState(() => !params.get('adSet') && !params.get('ad'));
  useEffect(() => {
    if (!newAdSet) return;
    const own = browserCountry();
    if (own) setAdSet((current) => (current.locations.length ? current : { ...current, locations: [own] }));
  }, [newAdSet]);

  useEffect(() => {
    let cancelled = false;
    const byId = (id: string) => ({ params: { path: { accountId, id } } });
    (async () => {
      const networks = await unwrap<{ items: Network[] }>(api.GET('/v1/networks'));
      const links = await unwrap<{ items: Connection[] }>(
        api.GET('/v1/ad-accounts/{accountId}/connections', { params: { path: { accountId }, query: { refresh: 'false' } } }),
      ).catch(() => ({ items: [] as Connection[] }));
      // A new ad set starts on every network that can publish now.
      const usable = networks.items.filter((n) => !n.needsConnection || links.items.some((c) => c.networkKey === n.key && c.ready));
      let { campaign: campaignId, adSet: adSetId } = ids;
      if (ids.ad) {
        const loaded = await unwrap<Ad>(api.GET('/v1/ad-accounts/{accountId}/ads/{id}', byId(ids.ad)));
        adSetId = loaded.adSetId;
        const assets = await Promise.all(
          loaded.current.assetIds.map((id) => unwrap<Asset>(api.GET('/v1/ad-accounts/{accountId}/assets/{id}', byId(id)))),
        );
        if (!cancelled) (setAd(adForm(loaded)), setMedia(assets), setLoadedAd(loaded));
      }
      if (adSetId) {
        const loaded = await unwrap<AdSet>(api.GET('/v1/ad-accounts/{accountId}/ad-sets/{id}', byId(adSetId)));
        campaignId = loaded.campaignId;
        if (!cancelled) {
          const form = { ...adSetForm(loaded), autoSplit: loaded.autoSplit ?? null };
          setAdSet(form);
          setLoadedSet(form);
        }
      } else if (!cancelled) {
        setAdSet((form) => ({ ...form, networks: usable.map((n) => n.key) }));
      }
      if (campaignId) {
        const loaded = await unwrap<Campaign>(api.GET('/v1/ad-accounts/{accountId}/campaigns/{id}', byId(campaignId)));
        if (!cancelled) setCampaign({ name: loaded.name, objective: loaded.objective });
      }
      if (!cancelled) {
        setCatalog(networks.items);
        setConnections(links.items);
        unwrap<{ businessName: string | null; logoAssetId: string | null }>(
          api.GET('/v1/ad-accounts/{accountId}/profile', { params: { path: { accountId } } }),
        )
          .then((p) => setProfileReady(Boolean(p.businessName && p.logoAssetId)))
          .catch(() => undefined);
        setIds({ campaign: campaignId, adSet: adSetId, ad: ids.ad });
      }
    })()
      .catch((caught) => !cancelled && setError(errorText(caught)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // Loads once, from the address the page was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Editing what is live on Meta restarts its learning: say so before it is saved.
  const liveOnMeta = loadedAd?.deliveries.some((d) => d.networkKey === 'meta' && d.state === 'live') ?? false;
  const adChanged =
    loadedAd !== null &&
    (JSON.stringify(adForm(loadedAd)) !== JSON.stringify(ad) ||
      [...loadedAd.current.assetIds].sort().join() !== media.map((m) => m.id).sort().join());
  const resets = loadedSet && liveOnMeta && adSet.networks.includes('meta') ? learningResets(loadedSet, adSet, adChanged, 'meta') : [];

  const chosen = catalog.filter((n) => adSet.networks.includes(n.key));
  const limits = {
    media: smallest(chosen, 'maxMedia', 10),
    headlines: smallest(chosen, 'maxHeadlines', 15),
    headline: smallest(chosen, 'headlineMaxLength', 255),
    text: smallest(chosen, 'primaryTextMaxLength', 2200),
    description: smallest(chosen, 'descriptionMaxLength', 255),
  };

  const go = (next: Ids, nextStep: number) => {
    setIds(next);
    setStep(nextStep);
    const query = new URLSearchParams();
    if (next.campaign) query.set('campaign', next.campaign);
    if (next.adSet) query.set('adSet', next.adSet);
    if (next.ad) query.set('ad', next.ad);
    query.set('step', String(nextStep));
    router.replace('/create?' + query.toString());
    window.scrollTo(0, 0);
  };
  const run = async (action: () => Promise<void>) => {
    setSaving(true);
    setError('');
    setProblems([]);
    setNotice('');
    try {
      await action();
    } catch (caught) {
      setError(errorText(caught));
      if (caught instanceof ApiError && caught.problems.length > 1) setProblems(caught.problems.map((p) => p.message));
    } finally {
      setSaving(false);
    }
  };

  const saveCampaign = () =>
    run(async () => {
      const body = { name: campaign.name.trim(), objective: campaign.objective };
      const saved = ids.campaign
        ? await unwrap<Campaign>(
            api.PATCH('/v1/ad-accounts/{accountId}/campaigns/{id}', { params: { path: { accountId, id: ids.campaign } }, body }),
          )
        : await unwrap<Campaign>(api.POST('/v1/ad-accounts/{accountId}/campaigns', { params: { path: { accountId } }, body }));
      go({ ...ids, campaign: saved.id }, 1);
    });

  const saveAdSet = () =>
    run(async () => {
      const budget = toMicros(adSet.budget);
      if (!budget) throw new ApiError('Enter the budget as an amount, such as 20 or 12.50.', 0);
      const bidAmount =
        adSet.bidStrategy === 'auto'
          ? null
          : adSet.bidStrategy === 'target_roas'
            ? roasToMicros(adSet.bidAmount)
            : toMicros(adSet.bidAmount);
      if (adSet.bidStrategy !== 'auto' && !bidAmount)
        throw new ApiError(adSet.bidStrategy === 'target_roas' ? 'Enter the target return in percent, for example 400.' : 'Enter the bid amount as a number.', 0);
      const body = {
        name: adSet.name.trim(),
        budgetType: adSet.budgetType,
        budget,
        startsAt: fromLocalInput(adSet.startsAt),
        endsAt: fromLocalInput(adSet.endsAt),
        audience: {
          version: 1 as const,
          locations: adSet.locations,
          ageMin: adSet.ageMin,
          ageMax: adSet.ageMax,
          gender: adSet.gender,
          languages: adSet.languages,
          interests: [],
          keywords: adSet.networks.includes('amazon')
            ? adSet.keywords
                .split(/[\n,]+/)
                .map((k) => k.trim())
                .filter(Boolean)
                .slice(0, 1000)
            : [],
          customAudiences: adSet.networks.includes('meta') ? adSet.customAudiences : [],
        },
        bidStrategy: adSet.bidStrategy,
        bidAmount,
        purchaseSource: purchaseSource(adSet),
        networks: adSet.networks.map((key) => ({
          key,
          budgetPercent: adSet.split && adSet.networks.length > 1 ? (adSet.split[key] ?? 0) : null,
        })),
      };
      const saved = ids.adSet
        ? await unwrap<AdSet>(api.PATCH('/v1/ad-accounts/{accountId}/ad-sets/{id}', { params: { path: { accountId, id: ids.adSet } }, body }))
        : await unwrap<AdSet>(
            api.POST('/v1/ad-accounts/{accountId}/ad-sets', { params: { path: { accountId } }, body: { ...body, campaignId: ids.campaign! } }),
          );
      go({ ...ids, adSet: saved.id }, 2);
    });

  const saveAd = (mode: 'draft' | 'publish') =>
    run(async () => {
      const body = {
        name: ad.name.trim(),
        content: {
          assetIds: media.map((asset) => asset.id),
          headlines: ad.headlines.map((h) => h.trim()).filter(Boolean),
          primaryText: ad.primaryText.trim(),
          description: ad.description.trim(),
          cta: ad.cta,
          destinationUrl: ad.destinationUrl.trim(),
          utm: {},
          products: adSet.networks.includes('amazon') ? toProducts(ad.products) : [],
        },
      };
      const saved = ids.ad
        ? await unwrap<Ad>(api.PATCH('/v1/ad-accounts/{accountId}/ads/{id}', { params: { path: { accountId, id: ids.ad } }, body }))
        : await unwrap<Ad>(api.POST('/v1/ad-accounts/{accountId}/ads', { params: { path: { accountId } }, body: { ...body, adSetId: ids.adSet! } }));
      setLoadedAd(saved);
      go({ ...ids, ad: saved.id }, 2);
      if (mode === 'publish') {
        await unwrap(
          api.POST('/v1/ad-accounts/{accountId}/ads/{id}/publish', { params: { path: { accountId, id: saved.id } } }),
        );
        return router.push('/campaigns');
      }
      setNotice(`Saved as version ${saved.current.number}.`);
    });

  const reachable = (index: number) => index === 0 || (index === 1 && ids.campaign) || (index === 2 && ids.adSet);
  const editing = (patch: Partial<AdSetForm>) => setAdSet({ ...adSet, ...patch });

  if (loading) return <p className="text-mute">Loading…</p>;

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">{editingExisting ? 'Edit ad' : 'Create ad'}</h1>
          <p className="text-[13px] text-mute">Campaign › Ad set › Ad. One setup, formatted for every network you switch on.</p>
        </div>
        <span className="text-[12px] text-mute">{ids.ad ? 'Draft saved' : ids.campaign ? 'Saving as you go' : 'Not saved yet'}</span>
      </div>

      <div className="grid gap-3 lg:grid-cols-[220px_minmax(0,1fr)] xl:grid-cols-[220px_minmax(0,1fr)_380px]">
        <nav aria-label="Steps" className="h-fit rounded-lg border border-line bg-white p-2 lg:sticky lg:top-16">
          {STEPS.map((name, index) => {
            const label = index === 0 ? campaign.name : index === 1 ? adSet.name : ad.name;
            const done = index === 0 ? ids.campaign : index === 1 ? ids.adSet : ids.ad;
            return (
              <button
                key={name}
                type="button"
                disabled={!reachable(index)}
                onClick={() => setStep(index)}
                aria-current={index === step ? 'step' : undefined}
                className={
                  'flex cursor-pointer items-start gap-2 rounded-md px-2 py-2 text-left disabled:cursor-not-allowed disabled:opacity-50 ' +
                  (index === step ? 'bg-brand/8 text-brand' : 'hover:bg-soft') +
                  [' w-full', ' ml-3 w-[calc(100%-12px)]', ' ml-6 w-[calc(100%-24px)]'][index]
                }
              >
                <span
                  className={
                    'mt-0.5 grid h-4 w-4 flex-none place-items-center rounded-full text-[10px] font-bold ' +
                    (done ? 'bg-ok text-white' : 'border border-line text-mute')
                  }
                >
                  {done ? '✓' : index + 1}
                </span>
                <span className="min-w-0">
                  <span className="block text-[11px] font-semibold uppercase tracking-wide text-mute">{name}</span>
                  <span className="block truncate text-[13px] font-medium">{label || 'Untitled'}</span>
                </span>
              </button>
            );
          })}
        </nav>

        <div>
          {!canEdit ? <Banner tone="info">Your role can view this account but not change it.</Banner> : null}

          {step === 0 ? (
            <>
              <Section title="Campaign name">
                <TextInput id="campaign-name" aria-label="Campaign name" value={campaign.name} maxLength={150} onChange={(e) => setCampaign({ ...campaign, name: e.target.value })} />
              </Section>
              <Section title="Campaign goal" hint="What do you want people to do when they see your ad?">
                <div className="grid gap-2 sm:grid-cols-2">
                {GOALS.map((item) => (
                  <RadioOption
                    key={item.value}
                    name="goal"
                    value={item.value}
                    title={item.title}
                    hint={item.hint}
                    checked={campaign.objective === item.value}
                    onChange={(value) => {
                      const objective = value as Objective;
                      const autoNamed = campaign.name === goalName(campaign.objective);
                      setCampaign({ objective, name: autoNamed ? goalName(objective) : campaign.name });
                    }}
                  />
                ))}
                </div>
              </Section>
            </>
          ) : null}

          {step === 1 ? (
            <>
              <Section title="Ad set name">
                <TextInput id="ad-set-name" aria-label="Ad set name" value={adSet.name} maxLength={150} onChange={(e) => editing({ name: e.target.value })} />
              </Section>
              <Section title="Networks" hint="Each network you switch on gets the same ad in its own formats.">
                {catalog.map((network) => (
                  <div key={network.key} className="flex items-center justify-between border-b border-line py-2 last:border-0">
                    <span className="text-[13px]">
                      <b>{network.name}</b>
                      <span className="block text-[12px] text-mute">
                        {network.needsConnection ? 'Minimum budget set by the network' : `Minimum ${money(network.minDailyBudget, currency)} a day`}
                      </span>
                      {network.needsConnection && !connections.some((c) => c.networkKey === network.key && c.ready) ? (
                        <span className="block text-[12px] text-danger">
                          Not connected.{' '}
                          <Link href="/settings" className="font-semibold text-brand">
                            Connect in Settings
                          </Link>
                        </span>
                      ) : null}
                      {network.objectives && !network.objectives.includes(campaign.objective) ? (
                        <span className="block text-[12px] text-danger">This campaign goal can&apos;t run here yet.</span>
                      ) : null}
                    </span>
                    <Toggle
                      label={network.name}
                      checked={adSet.networks.includes(network.key)}
                      onChange={(on) =>
                        editing({ networks: on ? [...adSet.networks, network.key] : adSet.networks.filter((k) => k !== network.key) })
                      }
                    />
                  </div>
                ))}
                {adSet.networks.length > 1 ? (
                  <BudgetSplit
                    networks={catalog.filter((n) => adSet.networks.includes(n.key))}
                    split={adSet.split}
                    autoSplit={adSet.autoSplit ?? null}
                    onChange={(split) => editing({ split })}
                  />
                ) : null}
                <p className="mt-1 text-[12px] text-mute">Your ad shows across the Oyklane network: Oyklane stores, the Oykloom marketplace and partner websites, as sponsored products, in search and on banners.</p>
              </Section>

              {adSet.networks.includes('amazon') ? (
                <Section title="Amazon search keywords" hint="One per line. People searching Amazon for these words see your products. Leave empty and Amazon picks searches automatically.">
                  <TextArea
                    aria-label="Amazon search keywords"
                    rows={4}
                    value={adSet.keywords}
                    placeholder={'silver ring\nhandmade jewellery'}
                    onChange={(e) => editing({ keywords: e.target.value })}
                  />
                </Section>
              ) : null}
              {adSet.networks.includes('meta') ? (
                <MetaAudiences selected={adSet.customAudiences} onChange={(customAudiences) => editing({ customAudiences })} />
              ) : null}
              <Section title="Audience" hint="Who should see this ad.">
                <Field label="Locations">
                  <LocationPicker value={adSet.locations} onChange={(locations) => editing({ locations })} />
                </Field>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Field label="Age from" htmlFor="age-min">
                    <Select id="age-min" value={adSet.ageMin} onChange={(e) => editing({ ageMin: Number(e.target.value) })}>
                      {AGES.filter((a) => a <= adSet.ageMax).map((a) => (
                        <option key={a}>{a}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Age to" htmlFor="age-max">
                    <Select id="age-max" value={adSet.ageMax} onChange={(e) => editing({ ageMax: Number(e.target.value) })}>
                      {AGES.filter((a) => a >= adSet.ageMin).map((a) => (
                        <option key={a} value={a}>
                          {a === 65 ? '65+' : a}
                        </option>
                      ))}
                    </Select>
                  </Field>
                <Field label="Gender">
                  <div className="flex h-[30px] items-center gap-4 text-[13px]">
                    {(['all', 'female', 'male'] as const).map((g) => (
                      <label key={g} className="flex cursor-pointer items-center gap-2">
                        <input type="radio" name="gender" className="h-4 w-4 accent-ink" checked={adSet.gender === g} onChange={() => editing({ gender: g })} />
                        {g === 'all' ? 'All' : g === 'female' ? 'Women' : 'Men'}
                      </label>
                    ))}
                  </div>
                </Field>
                </div>
                <Field label="Languages" hint="None chosen means all languages.">
                  <div className="flex flex-wrap gap-2">
                    {LANGUAGES.map(([code, label]) => {
                      const on = adSet.languages.includes(code);
                      return (
                        <button
                          key={code}
                          type="button"
                          aria-pressed={on}
                          onClick={() => editing({ languages: on ? adSet.languages.filter((c) => c !== code) : [...adSet.languages, code] })}
                          className={'cursor-pointer rounded border px-2 py-0.5 text-[12px] ' + (on ? 'border-brand bg-brand text-white' : 'border-line bg-white hover:bg-soft')}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </Field>
              </Section>

              <Section title="Budget and schedule">
                <div className="mb-3 grid gap-2 sm:grid-cols-2">
                <RadioOption name="budget-type" value="daily" title="Daily budget" hint="Spend up to this each day" checked={adSet.budgetType === 'daily'} onChange={() => editing({ budgetType: 'daily' })} />
                <RadioOption
                  name="budget-type"
                  value="lifetime"
                  title="Lifetime budget"
                  hint="Spend up to this in total between the dates"
                  checked={adSet.budgetType === 'lifetime'}
                  onChange={() => editing({ budgetType: 'lifetime' })}
                />
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                <Field label={`${adSet.budgetType === 'daily' ? 'Daily' : 'Total'} budget${currency ? ` (${currency})` : ''}`} htmlFor="budget">
                  <TextInput id="budget" inputMode="decimal" value={adSet.budget} onChange={(e) => editing({ budget: e.target.value })} />
                </Field>
                  <Field label="Start" htmlFor="starts" hint="Empty: when approved.">
                    <TextInput id="starts" type="datetime-local" value={adSet.startsAt} onChange={(e) => editing({ startsAt: e.target.value })} />
                  </Field>
                  <Field label="End" htmlFor="ends" hint={adSet.budgetType === 'lifetime' ? 'Needed for a lifetime budget.' : 'Empty: until turned off.'}>
                    <TextInput id="ends" type="datetime-local" value={adSet.endsAt} onChange={(e) => editing({ endsAt: e.target.value })} />
                  </Field>
                </div>
              </Section>

              <Section title="Bidding">
                <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Bid strategy" htmlFor="bid">
                  <Select id="bid" value={adSet.bidStrategy} onChange={(e) => editing({ bidStrategy: e.target.value as AdSetForm['bidStrategy'] })}>
                    {Object.entries(BIDS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
                {adSet.bidStrategy !== 'auto' ? (
                  <Field
                    label={adSet.bidStrategy === 'target_roas' ? 'Target return (%)' : 'Amount'}
                    htmlFor="bid-amount"
                    hint={
                      adSet.bidStrategy === 'target_roas'
                        ? 'For example 400: every 1 spent should bring 4 in sales. On Meta this is a minimum: Meta only buys sales it expects to bring at least this. Google and Oyklane stores bid for it.'
                        : 'In your account currency.'
                    }
                  >
                    <TextInput id="bid-amount" inputMode="decimal" value={adSet.bidAmount} onChange={(e) => editing({ bidAmount: e.target.value })} />
                  </Field>
                ) : null}
                </div>
                {metaReturn(adSet) ? <MetaPurchaseSource form={adSet} objective={campaign.objective} onChange={editing} /> : null}
              </Section>
            </>
          ) : null}

          {step === 2 ? (
            <>
              {loadedAd?.liveVersionId ? (
                <Banner tone="info">
                  This ad is published. Saving changes makes a new version; the published one keeps running until you publish again.
                </Banner>
              ) : null}
              <StoreProductPicker
                onUse={(product, added, skipped) => {
                  const text = product.description || product.title;
                  setAd({
                    ...ad,
                    name: ad.name === NEW_AD.name ? product.title.slice(0, 150) : ad.name,
                    headlines: [product.title.slice(0, limits.headline)],
                    primaryText: text.slice(0, limits.text),
                    destinationUrl: product.url,
                  });
                  const ids = new Set(media.map((a) => a.id));
                  setMedia([...media, ...added.filter((a) => !ids.has(a.id))].slice(0, limits.media));
                  setNotice(
                    `Filled from “${product.title}”.${skipped ? ` ${skipped} photo${skipped === 1 ? '' : 's'} could not be added.` : ''}`,
                  );
                }}
              />
              <Section title="Ad name">
                <TextInput id="ad-name" aria-label="Ad name" value={ad.name} maxLength={150} onChange={(e) => setAd({ ...ad, name: e.target.value })} />
              </Section>
              <Section title={`Media (up to ${limits.media})`} hint="With more images, networks show the best performing ones more often.">
                <div className="flex flex-wrap gap-2">
                  {media.map((asset) => (
                    <div key={asset.id} className="relative">
                      <img src={assetUrl(asset, 'square')} alt={asset.name} className="h-20 w-20 rounded-md border border-line object-cover" />
                      <button
                        type="button"
                        aria-label={`Remove ${asset.name}`}
                        onClick={() => setMedia(media.filter((a) => a.id !== asset.id))}
                        className="absolute -right-1.5 -top-1.5 grid h-5 w-5 cursor-pointer place-items-center rounded-full border border-line bg-white text-[12px]"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  {media.length < limits.media ? (
                    <button
                      type="button"
                      onClick={() => setPicking(true)}
                      className="grid h-20 w-20 cursor-pointer place-items-center rounded-md border border-dashed border-mute text-xl text-mute hover:bg-soft"
                      aria-label="Add media"
                    >
                      +
                    </button>
                  ) : null}
                </div>
              </Section>
              <Section
                title="Write with AI"
                hint="Describe what you sell; pick the lines you like."
              >
                <AiWriter
                  accountId={accountId}
                  objective={campaign.objective}
                  networks={adSet.networks}
                  businessName={organisationName}
                  destinationUrl={ad.destinationUrl}
                  initialProduct={campaign.name === goalName(campaign.objective) ? '' : campaign.name}
                  onUseText={(text) => setAd({ ...ad, primaryText: text.slice(0, limits.text) })}
                  onUseHeadline={(text) => {
                    const empty = ad.headlines.findIndex((h) => !h.trim());
                    if (empty >= 0) setAd({ ...ad, headlines: ad.headlines.map((h, i) => (i === empty ? text : h)) });
                    else if (ad.headlines.length < limits.headlines) setAd({ ...ad, headlines: [...ad.headlines, text] });
                    else setAd({ ...ad, headlines: [...ad.headlines.slice(0, -1), text] });
                  }}
                  onUseDescription={(text) => setAd({ ...ad, description: text.slice(0, limits.description) })}
                />
              </Section>
              {adSet.networks.includes('amazon') ? (
                <Section title="Products on Amazon" hint="One per line: your seller SKU, or the ASIN (starts with B0) if you are a vendor. Amazon builds the ad from each product's listing.">
                  <TextArea
                    aria-label="Products on Amazon"
                    rows={3}
                    value={ad.products}
                    placeholder={'RING-SILVER-7\nB0ABCDEFGH'}
                    onChange={(e) => setAd({ ...ad, products: e.target.value })}
                  />
                </Section>
              ) : null}
              <Section title="Text and link">
              <Field label="Main text" htmlFor="primary" hint={`${ad.primaryText.length} / ${limits.text}`}>
                <TextArea id="primary" value={ad.primaryText} maxLength={limits.text} placeholder="Tell people what you're offering" onChange={(e) => setAd({ ...ad, primaryText: e.target.value })} />
              </Field>
              <Field label={`Headlines (up to ${limits.headlines})`}>
                {ad.headlines.map((headline, index) => (
                  <div key={index} className="mb-2 flex gap-2">
                    <TextInput
                      aria-label={`Headline ${index + 1}`}
                      value={headline}
                      maxLength={limits.headline}
                      placeholder={`Up to ${limits.headline} characters`}
                      onChange={(e) => setAd({ ...ad, headlines: ad.headlines.map((h, i) => (i === index ? e.target.value : h)) })}
                    />
                    {ad.headlines.length > 1 ? (
                      <Button aria-label={`Remove headline ${index + 1}`} onClick={() => setAd({ ...ad, headlines: ad.headlines.filter((_, i) => i !== index) })}>
                        ×
                      </Button>
                    ) : null}
                  </div>
                ))}
                {ad.headlines.length < limits.headlines ? (
                  <button type="button" onClick={() => setAd({ ...ad, headlines: [...ad.headlines, ''] })} className="cursor-pointer text-[12px] font-semibold text-brand">
                    + Add headline
                  </button>
                ) : null}
              </Field>
              <Field label="Description" htmlFor="description" hint={`${ad.description.length} / ${limits.description}`}>
                <TextInput id="description" value={ad.description} maxLength={limits.description} onChange={(e) => setAd({ ...ad, description: e.target.value })} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Call to action" htmlFor="cta">
                  <Select id="cta" value={ad.cta} onChange={(e) => setAd({ ...ad, cta: e.target.value as CallToAction })}>
                    {Object.entries(CTA_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Website link" htmlFor="url">
                  <TextInput id="url" type="url" value={ad.destinationUrl} placeholder="https://" onChange={(e) => setAd({ ...ad, destinationUrl: e.target.value })} />
                </Field>
              </div>
              </Section>
            </>
          ) : null}

          <div className="sticky bottom-0 z-10 -mx-1 mt-3 rounded-lg border border-line bg-white/95 px-3 py-2.5 shadow-[0_-2px_8px_rgba(0,0,0,0.04)] backdrop-blur">
            {error ? (
              <Banner tone="danger">
                {error}
                {problems.length ? (
                  <ul className="mt-1 list-disc pl-5">
                    {problems.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                ) : null}
              </Banner>
            ) : null}
            {notice ? <Banner tone="ok">{notice}</Banner> : null}
            {resets.length && step > 0 ? (
              <Banner tone="info">
                <b>Meta will start learning again</b> because {listWords(resets)}. For about a week its results can be less steady and
                cost more. Make your changes together rather than one at a time.
              </Banner>
            ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {step > 0 ? <Button onClick={() => setStep(step - 1)}>Back</Button> : null}
            {step === 0 ? (
              <Button variant="primary" disabled={!canEdit || saving} onClick={saveCampaign}>
                {saving ? 'Saving…' : 'Next: Ad set'}
              </Button>
            ) : null}
            {step === 1 ? (
              <Button variant="primary" disabled={!canEdit || saving} onClick={saveAdSet}>
                {saving ? 'Saving…' : 'Next: Ad'}
              </Button>
            ) : null}
            {step === 2 ? (
              <>
                <Button disabled={!canEdit || saving} onClick={() => saveAd('draft')}>
                  Save draft
                </Button>
                <Button variant="primary" disabled={!canEdit || saving} onClick={() => saveAd('publish')}>
                  {saving ? 'Publishing…' : 'Publish'}
                </Button>
              </>
            ) : null}
            {step === 2 ? <span className="text-[12px] text-mute">Publish runs the checks, then sends the ad to every network you switched on.</span> : null}
          </div>
          </div>
        </div>

        <aside className="h-fit space-y-3 lg:col-span-2 xl:sticky xl:top-16 xl:col-span-1">
          <div className="rounded-lg border border-line bg-white p-3">
          <h2 className="mb-2 text-[14px] font-semibold">Ad preview</h2>
          <AdPreview
            google={adSet.networks.includes('google')}
            headlines={ad.headlines.filter((h) => h.trim())}
            accountId={accountId}
            pageName={organisationName}
            asset={media[0] ?? null}
            primaryText={ad.primaryText}
            headline={ad.headlines.find(Boolean) ?? ''}
            description={ad.description}
            cta={ad.cta}
            destinationUrl={ad.destinationUrl}
          />
          </div>
          {loadedAd?.deliveries.length ? (
            <div className="rounded-lg border border-line bg-white p-3">
              <h2 className="mb-1 text-[14px] font-semibold">Delivery</h2>
              <Delivery effective={loadedAd.effective} />
              <ul className="mt-2 space-y-1 text-[12px]">
                {loadedAd.deliveries.map((d) => (
                  <li key={d.networkKey} className="flex justify-between gap-2">
                    <span>{d.network}</span>
                    <span className="text-mute">{d.state.replace(/_/g, ' ')}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {step === 2 ? (
            <div className="rounded-lg border border-line bg-white p-3">
              <Readiness networks={chosen} media={media} ad={ad} objective={campaign.objective} connections={connections} profileReady={profileReady} />
              <PolicyCheck
                accountId={accountId}
                networks={chosen.map((n) => n.key)}
                headlines={ad.headlines}
                primaryText={ad.primaryText}
                description={ad.description}
                link={ad.destinationUrl}
              />
            </div>
          ) : null}
          <div className="rounded-lg border border-line bg-white p-3">
          <h2 className="text-[14px] font-semibold">Summary</h2>
          <dl className="mt-1 text-[13px]">
            <Row label="Goal">{goalName(campaign.objective).replace(' campaign', '')}</Row>
            <Row label={adSet.budgetType === 'daily' ? 'Daily budget' : 'Total budget'}>{money(toMicros(adSet.budget), currency)}</Row>
            <Row label="Runs">
              {adSet.startsAt ? shortDate(fromLocalInput(adSet.startsAt)) : 'When approved'} – {adSet.endsAt ? shortDate(fromLocalInput(adSet.endsAt)) : 'until turned off'}
            </Row>
            <Row label="Audience">
              {adSet.locations.length ? adSet.locations.map((l) => l.label ?? l.value).slice(0, 2).join('; ') + (adSet.locations.length > 2 ? ` +${adSet.locations.length - 2}` : '') : 'Anywhere'}, {adSet.ageMin}–{adSet.ageMax === 65 ? '65+' : adSet.ageMax}
              {adSet.gender === 'all' ? '' : adSet.gender === 'female' ? ', women' : ', men'}
            </Row>
            <Row label="Networks">{chosen.map((n) => n.name).join(', ') || 'None yet'}</Row>
          </dl>
          </div>
        </aside>
      </div>

      {picking ? (
        <Modal title="Choose media" onClose={() => setPicking(false)} footer={<Button variant="primary" onClick={() => setPicking(false)}>Done</Button>}>
          <MediaPicker accountId={accountId} selected={media} max={limits.media} onChange={setMedia} />
        </Modal>
      ) : null}
    </>
  );
}

function Row(props: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-line py-1.5 last:border-0">
      <dt className="text-mute">{props.label}</dt>
      <dd className="text-right">{props.children}</dd>
    </div>
  );
}

/** Per network: what still stops this ad, and tips. Submitting enforces the same rules. */
function Readiness(props: {
  networks: Network[];
  media: Asset[];
  ad: AdForm;
  objective: Objective;
  connections: Connection[];
  profileReady: boolean;
}) {
  if (props.networks.length === 0) return null;
  const { ad } = props;
  const headlines = ad.headlines.filter((h) => h.trim());
  return (
    <>
      <h2 className="text-[14px] font-semibold">Ready for each network</h2>
      {props.networks.map((network) => {
        const issues: Pick<AssetIssue, 'severity' | 'message'>[] = [];
        const error = (message: string) => issues.push({ severity: 'error', message });
        if (network.needsConnection && !props.connections.some((c) => c.networkKey === network.key && c.ready)) {
          error('Not connected yet. Connect it in Settings.');
        }
        if (network.objectives && !network.objectives.includes(props.objective)) error("Can't run this campaign goal yet.");
        // Amazon builds the ad from each product's listing: it needs products, not images or text.
        if (network.requiresProducts || network.usesCreative === false) {
          if (network.requiresProducts && toProducts(ad.products).length === 0) error('Add at least one product (SKU or ASIN).');
          const blocking = issues.some((i) => i.severity === 'error');
          return (
            <div key={network.key} className="mt-2">
              <Status tone={blocking ? 'danger' : 'ok'}>
                <b>{network.name}</b> · {blocking ? 'Not ready' : 'Ready'}
              </Status>
              <ul className="ml-4 mt-1 space-y-1 text-[13px]">
                {issues.map((issue) => (
                  <li key={issue.message} className="text-danger">
                    {issue.message}
                  </li>
                ))}
              </ul>
            </div>
          );
        }
        if (props.media.length === 0) error('Add at least one image.');
        for (const asset of props.media) {
          for (const issue of asset.issues.filter((i) => i.network === network.key)) {
            issues.push({ severity: issue.severity, message: `${asset.name}: ${issue.message}` });
          }
        }
        if (!/^https:\/\/\S+\.\S+/.test(ad.destinationUrl)) error('Add your website link (https://…).');
        if (network.minHeadlines && headlines.length < network.minHeadlines) {
          error(`Add at least ${network.minHeadlines} headlines (${headlines.length} so far).`);
        }
        const long = headlines.filter((h) => h.length > network.headlineMaxLength).length;
        if (long) error(`${long} headline${long > 1 ? 's are' : ' is'} over ${network.headlineMaxLength} characters.`);
        if (ad.primaryText.length > network.primaryTextMaxLength) error(`Main text is over ${network.primaryTextMaxLength} characters.`);
        if (network.requiresDescription && !ad.description.trim()) error('Add a description.');
        if (ad.description.length > network.descriptionMaxLength) error(`Description is over ${network.descriptionMaxLength} characters.`);
        if (network.callsToAction && !network.callsToAction.includes(ad.cta)) error("Can't show this button yet. Choose another.");
        if (network.key === 'google' && !props.profileReady) error('Add your business name and logo in Settings ▸ Business details.');
        if (!headlines.length && !ad.primaryText.trim()) issues.push({ severity: 'warning', message: 'Add a headline or main text.' });
        const blocking = issues.some((i) => i.severity === 'error');
        return (
          <div key={network.key} className="mt-2">
            <Status tone={blocking ? 'danger' : issues.length ? 'warn' : 'ok'}>
              <b>{network.name}</b> · {blocking ? 'Not ready' : 'Ready'}
            </Status>
            <ul className="ml-4 mt-1 space-y-1 text-[13px]">
              {issues.map((issue) => (
                <li key={issue.message} className={issue.severity === 'error' ? 'text-danger' : 'text-warn'}>
                  {issue.message}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </>
  );
}

/** How the ad set budget is shared between networks. */
function BudgetSplit(props: {
  networks: Network[];
  split: Record<string, number> | null;
  autoSplit: Record<string, number> | null;
  onChange: (split: Record<string, number> | null) => void;
}) {
  const even = Math.floor(100 / props.networks.length);
  const custom = props.split !== null;
  const total = props.networks.reduce((t, n) => t + (props.split?.[n.key] ?? 0), 0);
  const startCustom = () =>
    props.onChange(Object.fromEntries(props.networks.map((n, i) => [n.key, i === 0 ? 100 - even * (props.networks.length - 1) : even])));
  return (
    <div className="mt-3 rounded-md border border-line p-3">
      <div className="mb-2 text-[13px] font-semibold">Budget between networks</div>
      <div className="space-y-1">
        <RadioOption
          name="split"
          value="even"
          title="Automatic"
          hint="Starts even. Once a day Oyklane moves up to 20% of the budget to the network where a result costs less; every network keeps at least 10%."
          checked={!custom}
          onChange={() => props.onChange(null)}
        />
        <RadioOption name="split" value="custom" title="Set a share per network" hint="The shares must add up to 100%." checked={custom} onChange={startCustom} />
      </div>
      {!custom && props.autoSplit ? (
        <p className="mt-2 text-[12px] text-mute">
          Now:{' '}
          {props.networks
            .map((n) => `${n.name.split(' (')[0]} ${props.autoSplit?.[n.key] ?? Math.floor(100 / props.networks.length)}%`)
            .join(', ')}
          .
        </p>
      ) : null}
      {custom ? (
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {props.networks.map((n) => (
            <label key={n.key} className="flex items-center gap-2 text-[13px]">
              <span className="min-w-0 flex-1 truncate">{n.name}</span>
              <TextInput
                aria-label={`${n.name} share`}
                className="w-20 text-right"
                inputMode="numeric"
                value={String(props.split?.[n.key] ?? 0)}
                onChange={(e) => props.onChange({ ...props.split, [n.key]: Math.max(0, Math.min(100, Number(e.target.value.replace(/\D/g, '')) || 0)) })}
              />
              <span>%</span>
            </label>
          ))}
          <p className={'sm:col-span-2 text-[12px] ' + (total === 100 ? 'text-mute' : 'text-danger')}>
            {total === 100 ? 'Adds up to 100%.' : `Adds up to ${total}%. Make it 100%.`}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** Saved Meta audiences (customer lists, lookalikes) the ad set can reach on Meta. */
function MetaAudiences(props: {
  selected: { networkKey: string; id: string; name: string }[];
  onChange: (list: { networkKey: string; id: string; name: string }[]) => void;
}) {
  const { accountId } = useAccount();
  const [rows, setRows] = useState<{ id: string; name: string; type: string }[] | null>(null);
  useEffect(() => {
    unwrap<{ items: { id: string; name: string; type: string }[] }>(
      api.GET('/v1/ad-accounts/{accountId}/audiences', { params: { path: { accountId }, query: { networkKey: 'meta', refresh: 'false' } } }),
    )
      .then((r) => setRows(r.items))
      .catch(() => setRows([]));
  }, [accountId]);
  if (!rows || rows.length === 0) return null;
  const has = (id: string) => props.selected.some((a) => a.networkKey === 'meta' && a.id === id);
  return (
    <Section title="Meta audiences" hint="Reach a saved audience on Meta, such as a lookalike of your buyers. Leave all off to reach everyone in the places and ages below.">
      <div className="max-h-48 space-y-1 overflow-y-auto">
        {rows.map((a) => (
          <label key={a.id} className="flex items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              checked={has(a.id)}
              onChange={(e) =>
                props.onChange(
                  e.target.checked
                    ? [...props.selected, { networkKey: 'meta', id: a.id, name: a.name }]
                    : props.selected.filter((x) => !(x.networkKey === 'meta' && x.id === a.id)),
                )
              }
            />
            <span>{a.name}</span>
            <span className="text-mute">· {a.type}</span>
          </label>
        ))}
      </div>
    </Section>
  );
}

/** Meta's minimum return: the Pixel that counts website purchases, or a catalog's product set. */
function MetaPurchaseSource(props: { form: AdSetForm; objective: Objective; onChange: (patch: Partial<AdSetForm>) => void }) {
  const { accountId } = useAccount();
  const { form, onChange } = props;
  const [pixels, setPixels] = useState<{ id: string; name: string; events: { name: string; count: number }[] }[] | null>(null);
  const [sets, setSets] = useState<{ id: string; name: string; productCount: number | null }[] | null>(null);
  const [setsFor, setSetsFor] = useState('');
  const [loadingSets, setLoadingSets] = useState(false);
  const [setsError, setSetsError] = useState('');
  useEffect(() => {
    unwrap<{ items: { id: string; name: string; events: { name: string; count: number }[] }[] }>(
      api.GET('/v1/ad-accounts/{accountId}/events', { params: { path: { accountId }, query: { networkKey: 'meta', refresh: 'false' } } }),
    )
      .then((r) => setPixels(r.items))
      .catch(() => setPixels([]));
  }, [accountId]);

  const loadSets = async () => {
    const catalogId = form.catalogId.trim();
    if (!/^\d+$/.test(catalogId)) return setSetsError('Enter the catalog ID (numbers only).');
    setLoadingSets(true);
    setSetsError('');
    try {
      const r = await unwrap<{ items: { id: string; name: string; productCount: number | null }[] }>(
        api.GET('/v1/ad-accounts/{accountId}/catalogs/{catalogId}/product-sets', {
          params: { path: { accountId, catalogId }, query: { networkKey: 'meta', refresh: 'false' } },
        }),
      );
      setSets(r.items);
      setSetsFor(catalogId);
      if (r.items.length && !r.items.some((p) => p.id === form.productSetId)) onChange({ productSetId: r.items[0]!.id });
    } catch (caught) {
      setSets(null);
      setSetsError(errorText(caught));
    } finally {
      setLoadingSets(false);
    }
  };

  if (props.objective !== 'sales') {
    return (
      <Banner tone="danger">
        Meta bids for a minimum return only in sales campaigns. Choose another bid strategy, or turn Meta off for this ad set.
      </Banner>
    );
  }
  const purchases = (p: { events: { name: string; count: number }[] }) =>
    p.events.filter((e) => e.name.toLowerCase() === 'purchase').reduce((sum, e) => sum + e.count, 0);
  return (
    <div className="mt-1 border-t border-line pt-3">
      <Field label="Meta counts purchases from" hint="Meta sets this when the ad set is first published. To change it later, make a new ad set.">
        <div className="grid gap-2 sm:grid-cols-2">
          <RadioOption
            name="purchase-kind"
            value="pixel"
            title="Website purchases (Meta Pixel)"
            hint="Your ad's own images and text"
            checked={form.purchaseKind === 'pixel'}
            onChange={() => onChange({ purchaseKind: 'pixel' })}
          />
          <RadioOption
            name="purchase-kind"
            value="catalog"
            title="Catalog products"
            hint="Products from your Meta catalog, each with its photo, name and price"
            checked={form.purchaseKind === 'catalog'}
            onChange={() => onChange({ purchaseKind: 'catalog' })}
          />
        </div>
      </Field>
      {form.purchaseKind === 'pixel' ? (
        pixels && pixels.length ? (
          <Field label="Meta Pixel" htmlFor="pixel" hint="Purchases in the last 7 days. Meta needs purchases with their value to bid for a return.">
            <Select id="pixel" value={form.pixelId} onChange={(e) => onChange({ pixelId: e.target.value })}>
              <option value="">Choose a Pixel</option>
              {pixels.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {purchases(p)} purchases
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label="Meta Pixel ID" htmlFor="pixel" hint={pixels ? 'No Pixels found on your Meta ad account. Enter its ID from Meta Events Manager.' : 'Loading your Pixels…'}>
            <TextInput id="pixel" inputMode="numeric" value={form.pixelId} onChange={(e) => onChange({ pixelId: e.target.value })} />
          </Field>
        )
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Catalog ID" htmlFor="catalog" hint="From Meta Commerce Manager. Share the catalog with Oyklane's business first.">
            <div className="flex gap-2">
              <TextInput id="catalog" inputMode="numeric" value={form.catalogId} onChange={(e) => onChange({ catalogId: e.target.value, productSetId: '' })} />
              <Button type="button" onClick={loadSets} disabled={loadingSets}>
                {loadingSets ? 'Loading…' : 'Show product sets'}
              </Button>
            </div>
            {setsError ? <p className="mt-1 text-[12px] text-danger">{setsError}</p> : null}
          </Field>
          <Field label="Product set" htmlFor="product-set" hint="Meta shows products from this set.">
            {sets && setsFor === form.catalogId.trim() ? (
              <Select id="product-set" value={form.productSetId} onChange={(e) => onChange({ productSetId: e.target.value })}>
                {sets.length ? null : <option value="">No product sets in this catalog</option>}
                {sets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.productCount !== null ? ` · ${p.productCount} products` : ''}
                  </option>
                ))}
              </Select>
            ) : (
              <TextInput id="product-set" inputMode="numeric" placeholder="Show product sets, or enter the ID" value={form.productSetId} onChange={(e) => onChange({ productSetId: e.target.value })} />
            )}
          </Field>
        </div>
      )}
    </div>
  );
}
