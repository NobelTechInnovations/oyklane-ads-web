'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useAccount, useCurrency } from '@/api/account';
import { api } from '@/api/client';
import { count, microsToInput, money, shortDate, toMicros } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import { Banner, Button, DataTable, Field, Modal, PageHeader, Section, Select, TextInput, Toggle } from '@/ui';
import { useUrlState } from '@/ui/url-state';

type Category = 'purchase' | 'lead' | 'sign_up' | 'add_to_cart' | 'begin_checkout' | 'contact' | 'subscribe' | 'page_view' | 'other';

interface Action {
  id: string;
  name: string;
  eventName: string;
  urlContains: string | null;
  category: Category;
  counting: 'every' | 'one';
  clickWindowDays: number;
  valueMode: 'event' | 'fixed' | 'none';
  fixedValue: string | null;
  primary: boolean;
  status: 'active' | 'archived';
}

interface Row {
  action: Action;
  conversions: number;
  value: string;
  fromAds: number;
  byChannel: { channel: string; conversions: number; value: string }[];
  byAd: { adId: string; network: string | null; conversions: number; value: string }[];
  lastAt: string | null;
}

const CATEGORIES: Record<Category, string> = {
  purchase: 'Purchase',
  lead: 'Lead',
  sign_up: 'Sign-up',
  add_to_cart: 'Add to cart',
  begin_checkout: 'Begin checkout',
  contact: 'Contact',
  subscribe: 'Subscribe',
  page_view: 'Page view',
  other: 'Other',
};
const CHANNELS: Record<string, string> = {
  meta: 'Meta ads',
  google: 'Google ads',
  oyklane: 'Oyklane ads',
  search: 'Search (unpaid)',
  social: 'Social (unpaid)',
  email: 'Email',
  referral: 'Other websites',
  direct: 'Direct',
};
const RANGES = { '7': 'Last 7 days', '30': 'Last 30 days', '90': 'Last 90 days' } as const;
const EVENTS = ['Purchase', 'Lead', 'CompleteRegistration', 'AddToCart', 'InitiateCheckout', 'Subscribe', 'Contact'];

const EMPTY: Action = {
  id: '',
  name: '',
  eventName: 'Purchase',
  urlContains: null,
  category: 'purchase',
  counting: 'every',
  clickWindowDays: 30,
  valueMode: 'event',
  fixedValue: null,
  primary: true,
  status: 'active',
};

function ActionForm(props: { initial: Action; onClose: () => void; onSaved: () => void }) {
  const { accountId } = useAccount();
  const [form, setForm] = useState(props.initial);
  const [value, setValue] = useState(microsToInput(props.initial.fixedValue));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Partial<Action>) => setForm({ ...form, ...patch });
  const save = async () => {
    setSaving(true);
    setError('');
    const body = {
      name: form.name,
      eventName: form.eventName,
      urlContains: form.urlContains || null,
      category: form.category,
      counting: form.counting,
      clickWindowDays: form.clickWindowDays,
      valueMode: form.valueMode,
      fixedValue: form.valueMode === 'fixed' ? toMicros(value) : null,
      primary: form.primary,
    };
    try {
      if (form.id) {
        await unwrap(api.PATCH('/v1/ad-accounts/{accountId}/conversions/actions/{id}', { params: { path: { accountId, id: form.id } }, body }));
      } else {
        await unwrap(api.POST('/v1/ad-accounts/{accountId}/conversions/actions', { params: { path: { accountId } }, body }));
      }
      props.onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      title={form.id ? 'Edit conversion' : 'New conversion'}
      onClose={props.onClose}
      footer={
        <>
          <Button onClick={props.onClose}>Cancel</Button>
          <Button variant="primary" disabled={saving || !form.name.trim() || !form.eventName.trim()} onClick={() => void save()}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </>
      }
    >
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" htmlFor="c-name">
          <TextInput id="c-name" value={form.name} maxLength={100} placeholder="Booked a demo" onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="Kind" htmlFor="c-cat">
          <Select id="c-cat" value={form.category} onChange={(e) => set({ category: e.target.value as Category })}>
            {Object.entries(CATEGORIES).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Event" htmlFor="c-event" hint="A standard event, or your own name such as BookDemo.">
          <TextInput id="c-event" list="c-events" value={form.eventName} maxLength={50} onChange={(e) => set({ eventName: e.target.value })} />
          <datalist id="c-events">
            {EVENTS.map((e) => (
              <option key={e} value={e} />
            ))}
          </datalist>
        </Field>
        <Field label="Only on pages containing (optional)" htmlFor="c-url" hint="For example /thank-you.">
          <TextInput id="c-url" value={form.urlContains ?? ''} maxLength={200} onChange={(e) => set({ urlContains: e.target.value })} />
        </Field>
        <Field label="Count" htmlFor="c-count">
          <Select id="c-count" value={form.counting} onChange={(e) => set({ counting: e.target.value as Action['counting'] })}>
            <option value="every">Every conversion (best for sales)</option>
            <option value="one">One per person per ad click (best for leads)</option>
          </Select>
        </Field>
        <Field label="Credit to an ad clicked up to" htmlFor="c-window">
          <Select id="c-window" value={String(form.clickWindowDays)} onChange={(e) => set({ clickWindowDays: Number(e.target.value) })}>
            {[1, 7, 14, 30, 60, 90].map((d) => (
              <option key={d} value={d}>
                {d} day{d === 1 ? '' : 's'} before
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Value" htmlFor="c-value">
          <Select id="c-value" value={form.valueMode} onChange={(e) => set({ valueMode: e.target.value as Action['valueMode'] })}>
            <option value="event">The value sent with the event</option>
            <option value="fixed">The same value each time</option>
            <option value="none">No value</option>
          </Select>
        </Field>
        {form.valueMode === 'fixed' ? (
          <Field label="Value of each conversion" htmlFor="c-fixed">
            <TextInput id="c-fixed" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
          </Field>
        ) : null}
      </div>
      <div className="mt-3">
        <Toggle label="Count it in results (reports, recommendations and bidding)" checked={form.primary} onChange={(on) => set({ primary: on })} />
      </div>
    </Modal>
  );
}

/** Conversions: which events count as results, their numbers, and where they came from. */
export default function ConversionsPage() {
  const { accountId, canEdit } = useAccount();
  const currency = useCurrency();
  const [days, setDays] = useUrlState<keyof typeof RANGES>('days', '30', Object.keys(RANGES) as (keyof typeof RANGES)[]);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [archived, setArchived] = useState<Action[]>([]);
  const [editing, setEditing] = useState<Action | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [report, all] = await Promise.all([
        unwrap<{ items: Row[] }>(
          api.GET('/v1/ad-accounts/{accountId}/conversions/report', { params: { path: { accountId }, query: { days: Number(days) } } }),
        ),
        unwrap<{ items: Action[] }>(api.GET('/v1/ad-accounts/{accountId}/conversions/actions', { params: { path: { accountId } } })),
      ]);
      setRows(report.items);
      setArchived(all.items.filter((a) => a.status === 'archived'));
    } catch (e) {
      setError(errorText(e));
      setRows([]);
    }
  }, [accountId, days]);
  useEffect(() => {
    void load();
  }, [load]);

  const setStatus = async (action: Action, status: Action['status']) => {
    try {
      await unwrap(
        api.PATCH('/v1/ad-accounts/{accountId}/conversions/actions/{id}', { params: { path: { accountId, id: action.id } }, body: { status } }),
      );
      await load();
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <>
      <PageHeader
        title="Conversions"
        subtitle="Which events count as results, and the ad that brought each one. Events come from the Oyk Tag, your server (Conversions API) and your Oyklane store's orders."
        actions={
          <div className="flex gap-2">
            <Select aria-label="Date range" className="max-w-40" value={days} onChange={(e) => setDays(e.target.value as keyof typeof RANGES)}>
              {Object.entries(RANGES).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
            {canEdit ? (
              <Button variant="primary" onClick={() => setEditing(EMPTY)}>
                + New conversion
              </Button>
            ) : null}
          </div>
        }
      />
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {rows === null ? <p className="text-[13px] text-mute">Loading…</p> : null}
      {rows && rows.length ? (
        <Section title="Conversion actions" hint="Results in reports are the actions marked “In results”. Each conversion is credited to the last ad clicked inside its window.">
          <DataTable
            columns={['Name', 'Event', 'Counts', 'Window', 'Conversions', 'Value', 'From ads', 'Last', '']}
            leftColumns={3}
            minWidth={860}
            rows={rows.map((r) => [
              <button key="n" type="button" className="cursor-pointer text-left font-semibold text-brand" onClick={() => setOpen(open === r.action.id ? null : r.action.id)}>
                {r.action.name}
                {r.action.primary ? <span className="ml-1.5 rounded bg-soft px-1 text-[11px] font-normal text-mute">In results</span> : null}
              </button>,
              `${r.action.eventName}${r.action.urlContains ? ` on “${r.action.urlContains}”` : ''}`,
              r.action.counting === 'one' ? 'One per click' : 'Every',
              `${r.action.clickWindowDays} d`,
              count(r.conversions),
              r.action.valueMode === 'none' ? '—' : money(r.value, currency),
              count(r.fromAds),
              r.lastAt ? shortDate(r.lastAt) : '—',
              canEdit ? (
                <span key="a" className="flex gap-2 whitespace-nowrap">
                  <button type="button" className="cursor-pointer text-[12px] font-semibold text-brand" onClick={() => setEditing(r.action)}>
                    Edit
                  </button>
                  <button type="button" className="cursor-pointer text-[12px] text-mute" onClick={() => void setStatus(r.action, 'archived')}>
                    Archive
                  </button>
                </span>
              ) : (
                ''
              ),
            ])}
          />
        </Section>
      ) : null}
      {rows
        ?.filter((r) => r.action.id === open)
        .map((r) => (
          <Section key={r.action.id} title={`${r.action.name}: where they came from`}>
            <div className="grid gap-4 md:grid-cols-2">
              <DataTable
                columns={['Channel', 'Conversions', 'Value']}
                leftColumns={1}
                minWidth={300}
                rows={r.byChannel.map((c) => [CHANNELS[c.channel] ?? c.channel, count(c.conversions), money(c.value, currency)])}
              />
              <DataTable
                columns={['Ad', 'Network', 'Conversions', 'Value']}
                leftColumns={2}
                minWidth={340}
                rows={r.byAd.map((a) => [
                  <Link key="ad" href={`/create?ad=${a.adId}&step=2`} className="text-brand">
                    Ad {a.adId.slice(-6)}
                  </Link>,
                  a.network ? (CHANNELS[a.network] ?? a.network) : '—',
                  count(a.conversions),
                  money(a.value, currency),
                ])}
              />
            </div>
          </Section>
        ))}
      {archived.length ? (
        <Section title="Archived" hint="Archived conversions do not count. Restore one to count it again.">
          <ul className="divide-y divide-line text-[13px]">
            {archived.map((a) => (
              <li key={a.id} className="flex items-center justify-between py-2">
                <span>
                  {a.name} <span className="text-mute">· {a.eventName}</span>
                </span>
                {canEdit ? (
                  <Button size="sm" onClick={() => void setStatus(a, 'active')}>
                    Restore
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      <p className="mt-2 text-[12px] text-mute">
        Send events from your website with the Oyk Tag, or from your server with a key in{' '}
        <Link href="/tracking" className="text-brand">
          Tracking ▸ Server events
        </Link>
        . The API is described at /v1/docs.
      </p>
      {editing ? (
        <ActionForm
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      ) : null}
    </>
  );
}
