'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { count, microsToInput, money, toMicros } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import { Banner, Button, Field, Select, Status, TextInput } from '@/ui';

export const UNIT_FORMATS: Record<string, string> = {
  banner_728x90: 'Leaderboard, 728 × 90',
  banner_970x250: 'Billboard, 970 × 250',
  banner_300x250: 'Medium rectangle, 300 × 250',
  banner_336x280: 'Large rectangle, 336 × 280',
  banner_300x600: 'Half page, 300 × 600',
  banner_160x600: 'Skyscraper, 160 × 600',
  banner_320x50: 'Mobile banner, 320 × 50',
  banner_320x100: 'Large mobile banner, 320 × 100',
  responsive: 'Responsive: fits the space',
  native_feed: 'In-feed: looks like your own posts',
  sponsored_products: 'Product ads: a row of products',
};
export const UNIT_POSITIONS: Record<string, string> = {
  header: 'Header',
  footer: 'Footer',
  sidebar: 'Sidebar',
  in_content: 'Inside articles',
  in_feed: 'In a list or feed',
  other: 'Somewhere else',
};

interface Numbers {
  requests: number;
  filled: number;
  impressions: number;
  viewable: number;
  clicks: number;
  invalidClicks: number;
  invalidImpressions: number;
  spend: string;
  earnings: string;
}
interface Unit {
  id: string;
  unitKey: string;
  name: string;
  format: string;
  position: string;
  maxAds: number;
  floorCpm: string | null;
  status: 'active' | 'paused';
  snippet: string;
  numbers: Numbers | null;
}

const share = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—');

function Copy({ text }: { text: string }) {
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
      {copied ? 'Copied' : 'Copy the code'}
    </Button>
  );
}

function UnitRow(props: { unit: Unit; currency: string; canEdit: boolean; onChanged: () => void }) {
  const { accountId } = useAccount();
  const { unit } = props;
  const n = unit.numbers;
  const [open, setOpen] = useState(false);
  const [floor, setFloor] = useState(microsToInput(unit.floorCpm));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const change = async (body: { status?: 'active' | 'paused'; floorCpm?: string | null }) => {
    setBusy(true);
    setError('');
    try {
      await unwrap(
        api.PATCH('/v1/ad-accounts/{accountId}/publisher/units/{unitId}', {
          params: { path: { accountId, unitId: unit.id } },
          body,
        }),
      );
      props.onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const saveFloor = () => {
    if (!floor.trim()) return void change({ floorCpm: null });
    const micros = toMicros(floor);
    if (!micros) return setError('Enter the lowest price as an amount, such as 2 or 1.50.');
    void change({ floorCpm: micros });
  };
  return (
    <li className="rounded-md border border-line bg-white p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <b className="text-[14px]">{unit.name}</b>
          <p className="text-[12px] text-mute">
            {UNIT_FORMATS[unit.format] ?? unit.format} · {UNIT_POSITIONS[unit.position] ?? unit.position}
            {unit.format === 'sponsored_products' ? ` · up to ${unit.maxAds} ads` : ''} · {unit.unitKey}
          </p>
        </div>
        <Status tone={unit.status === 'active' ? 'ok' : 'idle'}>{unit.status === 'active' ? 'On' : 'Paused'}</Status>
      </div>
      <dl className="mt-2 grid grid-cols-3 gap-x-4 gap-y-1 text-[12px] sm:grid-cols-6">
        {[
          ['Ad requests', count(n?.requests ?? 0)],
          ['Filled', share(n?.filled ?? 0, n?.requests ?? 0)],
          ['Impressions', count(n?.impressions ?? 0)],
          ['Viewable', share(n?.viewable ?? 0, n?.impressions ?? 0)],
          ['Clicks', count(n?.clicks ?? 0)],
          ['Earned', money(n?.earnings ?? '0', props.currency)],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-mute">{label}</dt>
            <dd className="font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {n && n.invalidClicks > 0 ? (
        <p className="mt-1 text-[12px] text-mute">
          {count(n.invalidClicks)} clicks were not counted (robots, repeated or too fast) and earn nothing.
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => setOpen(!open)}>
          {open ? 'Hide the code' : 'Get the code'}
        </Button>
        {props.canEdit ? (
          <>
            <Button
              size="sm"
              disabled={busy}
              onClick={() =>
                void change({
                  status: unit.status === 'active' ? 'paused' : 'active',
                })
              }
            >
              {unit.status === 'active' ? 'Pause' : 'Turn on'}
            </Button>
            <span className="flex items-center gap-1.5 text-[12px]">
              <label htmlFor={`floor-${unit.id}`} className="text-mute">
                Lowest price per 1,000 impressions
              </label>
              <TextInput
                id={`floor-${unit.id}`}
                inputMode="decimal"
                className="w-24"
                value={floor}
                placeholder="Any"
                onChange={(e) => setFloor(e.target.value)}
              />
              {floor !== microsToInput(unit.floorCpm) ? (
                <Button size="sm" disabled={busy} onClick={saveFloor}>
                  Save
                </Button>
              ) : null}
            </span>
          </>
        ) : null}
      </div>
      {error ? <p className="mt-2 text-[13px] text-danger">{error}</p> : null}
      {open ? (
        <div className="mt-2 space-y-2">
          <p className="text-[12px] text-mute">
            Put this where the ads should show. The script line is needed once per page, even with several units.
          </p>
          <pre className="overflow-x-auto rounded-md border border-line bg-soft p-3 text-[12px] leading-relaxed">{unit.snippet}</pre>
          <Copy text={unit.snippet} />
        </div>
      ) : null}
    </li>
  );
}

/** A website's ad units: each place on its pages that shows ads, with its size, floor and numbers. */
export function AdUnits(props: { siteId: string; currency: string }) {
  const { accountId, canEdit } = useAccount();
  const [units, setUnits] = useState<Unit[] | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({
    name: '',
    format: 'responsive',
    position: 'footer',
    maxAds: '4',
    floor: '',
  });
  const [busy, setBusy] = useState(false);
  const path = { params: { path: { accountId, siteId: props.siteId } } };
  const load = useCallback(() => {
    unwrap<{ items: Unit[] }>(api.GET('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}/units', path))
      .then((r) => setUnits(r.items))
      .catch((e) => setError(errorText(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, props.siteId]);
  useEffect(load, [load]);

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    const floorCpm = form.floor.trim() ? toMicros(form.floor) : null;
    if (form.floor.trim() && !floorCpm) return setError('Enter the lowest price as an amount, such as 2 or 1.50.');
    setBusy(true);
    try {
      await unwrap(
        api.POST('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}/units', {
          ...path,
          body: {
            name: form.name,
            format: form.format as 'responsive',
            position: form.position as 'footer',
            ...(form.format === 'sponsored_products' ? { maxAds: Number(form.maxAds) } : {}),
            floorCpm,
          },
        }),
      );
      setForm({ ...form, name: '', floor: '' });
      setAdding(false);
      load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold">Ad units (last 30 days)</h3>
        {canEdit && !adding ? (
          <Button size="sm" onClick={() => setAdding(true)}>
            Add an ad unit
          </Button>
        ) : null}
      </div>
      <p className="mb-2 text-[12px] text-mute">
        An ad unit is one place on your pages, such as the footer or beside articles. Each has its own size, code and lowest price, and its
        own numbers.
      </p>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {adding ? (
        <form onSubmit={add} className="mb-3 rounded-md border border-line bg-soft p-3">
          <div className="grid gap-x-4 sm:grid-cols-2">
            <Field label="Name" htmlFor="unit-name" hint="Only you see it, e.g. “Footer, every page”.">
              <TextInput id="unit-name" maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Where it sits" htmlFor="unit-position">
              <Select id="unit-position" value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })}>
                {Object.entries(UNIT_POSITIONS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Format" htmlFor="unit-format" hint="Responsive suits most places: it picks a size that fits.">
              <Select id="unit-format" value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value })}>
                {Object.entries(UNIT_FORMATS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            {form.format === 'sponsored_products' ? (
              <Field label="Ads at once" htmlFor="unit-max">
                <Select id="unit-max" value={form.maxAds} onChange={(e) => setForm({ ...form, maxAds: e.target.value })}>
                  {['1', '2', '3', '4'].map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
            <Field
              label="Lowest price per 1,000 impressions (optional)"
              htmlFor="unit-floor"
              hint={`In ${props.currency}. Ads that would pay less are not shown here. Empty: any price.`}
            >
              <TextInput
                id="unit-floor"
                inputMode="decimal"
                value={form.floor}
                onChange={(e) => setForm({ ...form, floor: e.target.value })}
              />
            </Field>
          </div>
          <div className="flex gap-2">
            <Button type="submit" variant="primary" size="sm" disabled={busy}>
              {busy ? 'Adding…' : 'Add the ad unit'}
            </Button>
            <Button type="button" size="sm" onClick={() => setAdding(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      {units === null ? (
        <p className="text-[13px] text-mute">Loading…</p>
      ) : units.length ? (
        <ul className="space-y-2">
          {units.map((unit) => (
            <UnitRow key={unit.id} unit={unit} currency={props.currency} canEdit={canEdit} onChanged={load} />
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-mute">No ad units yet. Add one for each place on your pages where ads should show.</p>
      )}
    </div>
  );
}
