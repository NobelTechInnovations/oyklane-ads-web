'use client';

import { useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { shortDate } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import { Banner, Button, Status, Toggle } from '@/ui';

export interface SiteExchangeInfo {
  status: 'unavailable' | 'off' | 'category' | 'needs_ads_txt' | 'not_approved' | 'ready';
  adsTxtLine: string | null;
  sharePercent: number;
}

const STATUS: Record<SiteExchangeInfo['status'], { tone: 'ok' | 'warn' | 'idle'; text: string }> = {
  unavailable: { tone: 'idle', text: 'Not available yet' },
  off: { tone: 'idle', text: 'Off' },
  category: { tone: 'idle', text: 'Not offered for this kind of site' },
  needs_ads_txt: { tone: 'warn', text: 'Add the line to ads.txt' },
  not_approved: { tone: 'warn', text: 'Waiting for the site to be approved' },
  ready: { tone: 'ok', text: 'On' },
};

/**
 * Outside buyers: other ad platforms bid for the site's ad places in the same auction as Oyklane
 * ads, and the higher bid shows. The owner turns it on or off, adds one line to ads.txt, and
 * chooses whether the site's name is shown in Oyklane's public sellers list.
 */
export function SiteExchange(props: {
  site: {
    id: string;
    domains: string[];
    exchangeOn: boolean;
    exchangeShowName: boolean;
    adsTxtFoundAt: string | null;
    adsTxtCheckedAt: string | null;
    exchange: SiteExchangeInfo;
  };
  onChanged: () => void;
}) {
  const { accountId, canEdit } = useAccount();
  const { site } = props;
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'danger' | 'info'; text: string } | null>(null);
  const path = { params: { path: { accountId, siteId: site.id } } };
  const state = STATUS[site.exchange.status];

  const save = async (on: boolean, showName: boolean) => {
    setBusy(true);
    setMessage(null);
    try {
      await unwrap(api.PUT('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}/exchange', { ...path, body: { on, showName } }));
      props.onChanged();
    } catch (e) {
      setMessage({ tone: 'danger', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  const check = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await unwrap<{ found: boolean; url: string | null; looked: string[]; unreachable: boolean }>(
        api.POST('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}/exchange/check', path),
      );
      setMessage(
        r.found
          ? { tone: 'ok', text: `Found in ${r.url ?? 'your ads.txt'}.` }
          : r.unreachable
            ? { tone: 'info', text: `We could not read ${r.looked[0] ?? 'your ads.txt'}. Check that the file exists and opens in a browser.` }
            : { tone: 'info', text: 'Your ads.txt does not have the line yet. Add it exactly as shown, then check again.' },
      );
      props.onChanged();
    } catch (e) {
      setMessage({ tone: 'danger', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  if (site.exchange.status === 'unavailable')
    return <p className="text-[13px] text-mute">Outside buyers are not available yet.</p>;

  return (
    <div className="max-w-2xl space-y-4 text-[13px]">
      <p>
        Other ad platforms can bid for your ad places in the same auction as Oyklane ads. The higher bid shows, so you earn
        more from the same visits. You get {site.exchange.sharePercent}% of what outside buyers pay, added to your monthly
        earnings.
      </p>
      <div className="flex items-center justify-between rounded-md border border-line p-3">
        <div>
          <p className="font-semibold">Outside buyers</p>
          <Status tone={state.tone}>{state.text}</Status>
        </div>
        <Toggle
          label="Outside buyers"
          checked={site.exchangeOn}
          disabled={!canEdit || busy}
          onChange={(on) => void save(on, site.exchangeShowName)}
        />
      </div>

      {site.exchangeOn && site.exchange.status !== 'category' && site.exchange.adsTxtLine ? (
        <div className="space-y-2">
          <p className="font-semibold">1. Add this line to your ads.txt</p>
          <p className="text-mute">
            ads.txt is a plain text file at the top of your website (https://{site.domains[0] ?? 'yoursite.com'}/ads.txt). It tells
            buyers that Oyklane may sell your ad places. If you don’t have one, create it with just this line.
          </p>
          <pre className="overflow-x-auto rounded-md border border-line bg-soft p-3 text-[12px]">{site.exchange.adsTxtLine}</pre>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={() => {
                void navigator.clipboard.writeText(site.exchange.adsTxtLine ?? '').catch(() => undefined);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
            >
              {copied ? 'Copied' : 'Copy the line'}
            </Button>
            {canEdit ? (
              <Button size="sm" disabled={busy} onClick={() => void check()}>
                {busy ? 'Checking…' : 'Check now'}
              </Button>
            ) : null}
            <span className="text-[12px] text-mute">
              {site.adsTxtFoundAt
                ? `Found ${shortDate(site.adsTxtFoundAt)}`
                : site.adsTxtCheckedAt
                  ? `Not found when checked ${shortDate(site.adsTxtCheckedAt)}`
                  : 'Not checked yet'}
              . We check every day.
            </span>
          </div>
          <p className="pt-2 font-semibold">2. Your name in the sellers list</p>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={site.exchangeShowName}
              disabled={!canEdit || busy}
              onChange={(e) => void save(site.exchangeOn, e.target.checked)}
            />
            <span>
              Show my website’s name in Oyklane’s public sellers list (sellers.json). Otherwise buyers see only your domain.
            </span>
          </label>
        </div>
      ) : null}
      {site.exchange.status === 'category' ? (
        <Banner tone="info">Outside buyers are not offered for sites about children or education.</Banner>
      ) : null}
      <p className="text-[12px] text-mute">
        Outside ads follow your blocked advertisers and categories. Buyers get the page address, the country and the kind of
        device, never who the visitor is. In Europe, the UK and Switzerland they are offered only with your visitors’ consent
        from your consent tool.
      </p>
      {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
    </div>
  );
}
