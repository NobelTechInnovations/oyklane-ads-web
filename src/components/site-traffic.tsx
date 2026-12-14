'use client';

import { useEffect, useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { count, money } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import { Banner, DataTable, Select, Stat } from '@/ui';
import { SPOT_NAMES } from './site-process';
import type { SpotKind } from './site-process';

interface Traffic {
  pageViews: number;
  visitors: number;
  botPageViews: number;
  autoPageViews: number;
  byDay: { date: string; pageViews: number; visitors: number; impressions: number; earned: string }[];
  byDevice: { device: string; pageViews: number }[];
  byCountry: { country: string; pageViews: number }[];
  topPages: { path: string; pageViews: number }[];
  spots: { kind: SpotKind; impressions: number; viewable: number; clicks: number; earned: string }[];
  totals: {
    requests: number;
    filled: number;
    impressions: number;
    viewable: number;
    clicks: number;
    invalidClicks: number;
    reach: number;
    earned: string;
  };
  /** Requests left without an ad, by their main reason. */
  empty?: { reason: string; requests: number }[];
}

/** Why a place stayed empty, in the owner's words. */
const EMPTY: Record<string, string> = {
  no_ads: 'No advertiser is running an ad for your visitors’ country and your website’s currency',
  own: 'The ads running were your own, and your own ads never show on your own website',
  blocked: 'You blocked the ads that were running (Blocked ads)',
  category: 'The ads running do not suit what your website is about',
  frequency: 'The visitor had already seen these ads enough times that day',
  same_page: 'The advertiser was already shown on the same page',
  below_floor: 'Advertisers offered less than your lowest price',
  budget: 'Advertisers had spent their budget for the day',
  credit: 'Advertisers had used up their credit',
  excluded: 'Advertisers chose not to show on your website',
  quality: 'Advertisers kept their budget for other places',
};
const emptyText = (reason: string) => EMPTY[reason] ?? 'No ad was chosen';

/** Shown while a live website's places have asked for ads this week and none had one to show. */
export function NoAdsYet(props: { siteId: string }) {
  const { accountId } = useAccount();
  const [traffic, setTraffic] = useState<Traffic | null>(null);
  useEffect(() => {
    unwrap<Traffic>(
      api.GET('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}/traffic', {
        params: { path: { accountId, siteId: props.siteId }, query: { days: 7 } },
      }),
    )
      .then(setTraffic)
      .catch(() => setTraffic(null));
  }, [accountId, props.siteId]);
  const main = traffic?.empty?.[0];
  if (!traffic || !main || traffic.totals.filled > 0) return null;
  return (
    <Banner tone="info">
      Your code works, but no ad has shown in the last 7 days. Your pages asked for one {count(traffic.totals.requests)}{' '}
      {traffic.totals.requests === 1 ? 'time' : 'times'}. Main reason: {emptyText(main.reason)}.
    </Banner>
  );
}

const DEVICES: Record<string, string> = { desktop: 'Computers', mobile: 'Phones', tablet: 'Tablets', unknown: 'Unknown' };
const seenShare = (viewable: number, impressions: number) =>
  impressions ? `${Math.round((viewable / impressions) * 100)}%` : '—';
const countryName = (code: string) => {
  if (!code) return 'Unknown';
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
};

/** The website's page views and visitors (from the code) and its ads, by day and by kind of gap. */
export function SiteTraffic(props: { siteId: string; currency: string }) {
  const { accountId } = useAccount();
  const [days, setDays] = useState(30);
  const [traffic, setTraffic] = useState<Traffic | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setTraffic(null);
    unwrap<Traffic>(
      api.GET('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}/traffic', {
        params: { path: { accountId, siteId: props.siteId }, query: { days } },
      }),
    )
      .then(setTraffic)
      .catch((e) => setError(errorText(e)));
  }, [accountId, props.siteId, days]);

  if (error) return <Banner tone="danger">{error}</Banner>;
  const m = (micros: string) => money(micros, props.currency);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-[13px]">
        <label htmlFor={`days-${props.siteId}`}>Period</label>
        <Select id={`days-${props.siteId}`} className="w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </Select>
      </div>
      {!traffic ? (
        <p className="text-[13px] text-mute">Loading…</p>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Page views" value={count(traffic.pageViews)} note={`${count(traffic.autoPageViews)} with auto ads`} />
            <Stat label="Visitors" value={count(traffic.visitors)} />
            <Stat label="Ads shown" value={count(traffic.totals.impressions)} note={`${seenShare(traffic.totals.viewable, traffic.totals.impressions)} seen`} />
            <Stat label="People reached" value={count(traffic.totals.reach)} />
            <Stat label="Clicks" value={count(traffic.totals.clicks)} note={traffic.totals.invalidClicks ? `${count(traffic.totals.invalidClicks)} invalid, not paid` : undefined} />
            <Stat label="Earned" value={m(traffic.totals.earned)} />
          </div>
          {traffic.botPageViews ? (
            <p className="text-[12px] text-mute">
              {count(traffic.botPageViews)} page views by robots are left out of these numbers and never get ads.
            </p>
          ) : null}
          <div>
            <h3 className="mb-1 text-[13px] font-semibold">Auto ads by place</h3>
            {traffic.spots.length ? (
              <DataTable
                columns={['Place', 'Ads shown', 'Seen', 'Clicks', 'Earned']}
                minWidth={520}
                rows={traffic.spots.map((s) => [SPOT_NAMES[s.kind] ?? s.kind, count(s.impressions), seenShare(s.viewable, s.impressions), count(s.clicks), m(s.earned)])}
              />
            ) : (
              <p className="text-[13px] text-mute">No auto ads shown in this period.</p>
            )}
          </div>
          {traffic.empty?.length ? (
            <div>
              <h3 className="mb-1 text-[13px] font-semibold">Why places stayed empty</h3>
              <DataTable
                columns={['Main reason', 'Times', 'Share of requests']}
                minWidth={520}
                rows={traffic.empty.map((e) => [
                  <span key="r" className="whitespace-normal">
                    {emptyText(e.reason)}
                  </span>,
                  count(e.requests),
                  seenShare(e.requests, traffic.totals.requests),
                ])}
              />
            </div>
          ) : null}
          <div>
            <h3 className="mb-1 text-[13px] font-semibold">By day</h3>
            {traffic.byDay.length ? (
              <DataTable
                columns={['Day', 'Page views', 'Visitors', 'Ads shown', 'Earned']}
                minWidth={520}
                rows={[...traffic.byDay].reverse().map((d) => [d.date, count(d.pageViews), count(d.visitors), count(d.impressions), m(d.earned)])}
              />
            ) : (
              <p className="text-[13px] text-mute">No page views yet. They show once the code is on your pages.</p>
            )}
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <div>
              <h3 className="mb-1 text-[13px] font-semibold">Top pages</h3>
              <DataTable columns={['Page', 'Views']} minWidth={240} rows={traffic.topPages.map((p) => [<span key="p" className="break-all">{p.path}</span>, count(p.pageViews)])} />
            </div>
            <div>
              <h3 className="mb-1 text-[13px] font-semibold">Devices</h3>
              <DataTable columns={['Device', 'Views']} minWidth={200} rows={traffic.byDevice.map((d) => [DEVICES[d.device] ?? d.device, count(d.pageViews)])} />
            </div>
            <div>
              <h3 className="mb-1 text-[13px] font-semibold">Countries</h3>
              <DataTable columns={['Country', 'Views']} minWidth={200} rows={traffic.byCountry.map((c) => [countryName(c.country), count(c.pageViews)])} />
            </div>
          </div>
          <p className="text-[12px] text-mute">
            Visitors are counted with a random id in a first-party cookie on your site (_oyk_pv); pages are kept
            without their query string. Days are in your account’s time zone.
          </p>
        </>
      )}
    </div>
  );
}
