'use client';

import { useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { errorText, unwrap } from '@/api/request';
import { Banner, Button, Field, RadioOption, TextArea, Toggle } from '@/ui';
import { SPOT_NAMES } from './site-process';
import type { AutoAds, SpotKind } from './site-process';

const LOADS: { value: AutoAds['load']; title: string; hint: string }[] = [
  { value: 'light', title: 'Fewer ads', hint: 'Up to 3 a page.' },
  { value: 'balanced', title: 'Balanced', hint: 'Up to 5 a page. Suits most sites.' },
  { value: 'more', title: 'More ads', hint: 'Up to 8 a page, on long pages.' },
];
const SPOT_HINTS: Record<SpotKind, string> = {
  top: 'One wide ad between the menu and the page.',
  in_content: 'In long articles, at least a screen apart.',
  bottom: 'One ad after the content.',
  side_rail: 'Tall ads beside the content, on wide screens only.',
  anchor: 'A small bar at the bottom of the screen, with a close button.',
};

/**
 * Auto ads: the code finds the gaps on each page and fills the ones worth it. The owner chooses
 * how many ads, which kinds of gap and which pages stay without ads.
 */
export function AutoAdsSettings(props: { siteId: string; value: AutoAds; onSaved: () => void }) {
  const { accountId, canEdit } = useAccount();
  const [on, setOn] = useState(props.value.on);
  const [load, setLoad] = useState(props.value.load);
  const [spots, setSpots] = useState(props.value.spots);
  const [paths, setPaths] = useState(props.value.excludedPaths.join('\n'));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null);

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await unwrap(
        api.PUT('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}/auto-ads', {
          params: { path: { accountId, siteId: props.siteId } },
          body: {
            on,
            load,
            spots,
            excludedPaths: paths
              .split('\n')
              .map((p) => p.trim())
              .filter(Boolean)
              .slice(0, 50),
          },
        }),
      );
      setMessage({ tone: 'ok', text: 'Saved. Pages use the new settings from their next view.' });
      props.onSaved();
    } catch (e) {
      setMessage({ tone: 'danger', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-4">
      {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
      <div className="flex items-start gap-3">
        <Toggle label="Auto ads" checked={on} disabled={!canEdit} onChange={setOn} />
        <div className="text-[13px]">
          <div className="font-semibold">Auto ads {on ? 'on' : 'off'}</div>
          <p className="text-mute">
            The code finds the empty places on each page and fills the ones where ads are seen and earn the most. Ads are
            labelled “Sponsored”. Ad units you placed yourself show either way.
          </p>
        </div>
      </div>
      <fieldset disabled={!canEdit || !on} className="space-y-4 disabled:opacity-60">
        <div>
          <h3 className="mb-1 text-[13px] font-semibold">How many ads</h3>
          <div className="grid gap-2 sm:grid-cols-3">
            {LOADS.map((l) => (
              <RadioOption
                key={l.value}
                name={`load-${props.siteId}`}
                value={l.value}
                title={l.title}
                hint={l.hint}
                checked={load === l.value}
                onChange={(v) => setLoad(v as AutoAds['load'])}
              />
            ))}
          </div>
        </div>
        <div>
          <h3 className="mb-1 text-[13px] font-semibold">Where ads may go</h3>
          <div className="space-y-1.5">
            {(Object.keys(SPOT_NAMES) as SpotKind[]).map((kind) => (
              <label key={kind} className="flex cursor-pointer items-start gap-2 text-[13px]">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-brand"
                  checked={spots[kind]}
                  onChange={(e) => setSpots({ ...spots, [kind]: e.target.checked })}
                />
                <span>
                  <span className="font-medium">{SPOT_NAMES[kind]}</span>
                  <span className="block text-[12px] text-mute">{SPOT_HINTS[kind]}</span>
                </span>
              </label>
            ))}
          </div>
        </div>
        <Field
          label="Pages without ads"
          htmlFor={`paths-${props.siteId}`}
          hint="One per line, such as /checkout. A page and everything under it. Up to 50."
        >
          <TextArea
            id={`paths-${props.siteId}`}
            rows={4}
            value={paths}
            placeholder={'/checkout\n/account'}
            onChange={(e) => setPaths(e.target.value)}
          />
        </Field>
      </fieldset>
      <details className="text-[12px] text-mute">
        <summary className="cursor-pointer">For developers</summary>
        <ul className="mt-1 list-disc space-y-1 pl-5">
          <li>
            To keep ads out of one part of a page, add <code>data-oyk-no-ads</code> to its element.
          </li>
          <li>
            On sites that change pages without loading them again (single-page apps), call{' '}
            <code>window.oykSlots.pageChanged()</code> after each change.
          </li>
          <li>Auto ads never go inside forms, menus, lists, tables or links.</li>
        </ul>
      </details>
      {canEdit ? (
        <Button variant="primary" size="sm" disabled={busy} onClick={() => void save()}>
          {busy ? 'Saving…' : 'Save auto ads'}
        </Button>
      ) : null}
    </div>
  );
}
