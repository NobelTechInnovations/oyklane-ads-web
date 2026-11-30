'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAccount } from '@/api/account';
import { api, API_URL } from '@/api/client';
import { shortDate } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import type { TrackedSite } from '@/api/types';
import { Banner, Button, DataTable, Field, Section, TextArea, TextInput } from '@/ui';

interface SiteKey {
  id: string;
  name: string;
  prefix: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}
interface Checked {
  index: number;
  eventId: string | null;
  status: string;
  diagnostics: { level: 'error' | 'warning' | 'info'; code: string; message: string }[];
}

const EXAMPLE = JSON.stringify(
  [
    {
      event_name: 'Purchase',
      event_id: 'order-1001',
      event_time: 1764500000,
      event_source_url: 'https://shop.example.com/checkout/thank-you',
      user_data: { em: 'buyer@example.com', visitor_id: '<the _oyk_v cookie>' },
      custom_data: { value: 49.9, currency: 'USD', order_id: '1001' },
    },
  ],
  null,
  2,
);

/** Tracking ▸ Server events: Conversions API keys, how to send, and a checker. */
export function ServerEvents({ site }: { site: TrackedSite }) {
  const { accountId, canEdit } = useAccount();
  const path = { params: { path: { accountId, siteId: site.id } } };
  const [keys, setKeys] = useState<SiteKey[] | null>(null);
  const [name, setName] = useState('');
  const [secret, setSecret] = useState('');
  const [copied, setCopied] = useState(false);
  const [events, setEvents] = useState(EXAMPLE);
  const [checked, setChecked] = useState<Checked[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    unwrap<{ items: SiteKey[] }>(api.GET('/v1/ad-accounts/{accountId}/tracking/sites/{siteId}/keys', path))
      .then((r) => setKeys(r.items))
      .catch((e) => setError(errorText(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, site.id]);
  useEffect(load, [load]);

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      const made = await unwrap<SiteKey & { secret: string }>(
        api.POST('/v1/ad-accounts/{accountId}/tracking/sites/{siteId}/keys', { ...path, body: { name } }),
      );
      setSecret(made.secret);
      setName('');
      load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const revoke = async (id: string) => {
    try {
      await unwrap(
        api.DELETE('/v1/ad-accounts/{accountId}/tracking/sites/{siteId}/keys/{keyId}', {
          params: { path: { accountId, siteId: site.id, keyId: id } },
        }),
      );
      load();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const check = async () => {
    setBusy(true);
    setError('');
    setChecked(null);
    try {
      const parsed = JSON.parse(events) as unknown;
      const list = Array.isArray(parsed) ? parsed : [parsed];
      const result = await unwrap<{ events: Checked[] }>(
        api.POST('/v1/ad-accounts/{accountId}/tracking/sites/{siteId}/test-events', { ...path, body: { events: list as never } }),
      );
      setChecked(result.events);
    } catch (e) {
      setError(e instanceof SyntaxError ? 'The events are not valid JSON.' : errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const curl = `curl -X POST ${API_URL}/v1/conversions/events \\
  -H "Authorization: Bearer ${secret || 'oyk_live_…'}" \\
  -H "Content-Type: application/json" \\
  -d '{"events": [{"event_name": "Purchase", "event_id": "order-1001",
       "event_time": ${Math.floor(Date.now() / 1000)},
       "user_data": {"em": "buyer@example.com", "visitor_id": "<_oyk_v cookie>"},
       "custom_data": {"value": 49.9, "currency": "USD", "order_id": "1001"}}]}'`;

  return (
    <>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <Section title="Keys" hint="Your server sends events with a key. Each key belongs to this website; revoke it any time.">
        {secret ? (
          <Banner tone="ok">
            New key, shown only now: <code className="break-all font-mono text-[12px]">{secret}</code>{' '}
            <button
              type="button"
              className="cursor-pointer font-semibold text-brand"
              onClick={() => {
                void navigator.clipboard.writeText(secret).catch(() => undefined);
                setCopied(true);
              }}
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          </Banner>
        ) : null}
        {keys && keys.length ? (
          <DataTable
            columns={['Name', 'Key', 'Made', 'Last used', '']}
            leftColumns={2}
            minWidth={560}
            rows={keys.map((k) => [
              k.name,
              <code key="p" className="font-mono text-[12px]">
                {k.prefix}…
              </code>,
              shortDate(k.createdAt),
              k.revokedAt ? `Revoked ${shortDate(k.revokedAt)}` : k.lastUsedAt ? shortDate(k.lastUsedAt) : 'Not yet',
              !k.revokedAt && canEdit ? (
                <button key="r" type="button" className="cursor-pointer text-[12px] text-danger" onClick={() => void revoke(k.id)}>
                  Revoke
                </button>
              ) : (
                ''
              ),
            ])}
          />
        ) : keys ? (
          <p className="text-[13px] text-mute">No keys yet.</p>
        ) : null}
        {canEdit ? (
          <div className="mt-3 flex max-w-lg items-end gap-2">
            <Field label="New key name" htmlFor="key-name">
              <TextInput id="key-name" value={name} maxLength={100} placeholder="Checkout server" onChange={(e) => setName(e.target.value)} />
            </Field>
            <Button variant="primary" disabled={busy} onClick={() => void create()}>
              Make key
            </Button>
          </div>
        ) : null}
      </Section>
      <Section title="Send events" hint="POST up to 100 events at a time. Send the same event_id as the tag sends for the same action, and it counts once.">
        <pre className="overflow-x-auto rounded-md border border-line bg-soft p-3 text-[12px] leading-relaxed">{curl}</pre>
        <p className="mt-2 text-[12px] text-mute">
          Email and phone may be sent as SHA-256 or as text; text is hashed on arrival and never kept. Full reference: {API_URL}/v1/docs
        </p>
      </Section>
      <Section title="Test events" hint="Paste events as your server would send them. They are checked, not stored.">
        <TextArea aria-label="Events to check" rows={10} value={events} onChange={(e) => setEvents(e.target.value)} className="font-mono text-[12px]" />
        <div className="mt-2">
          <Button disabled={busy} onClick={() => void check()}>
            {busy ? 'Checking…' : 'Check events'}
          </Button>
        </div>
        {checked ? (
          <ul className="mt-3 space-y-2 text-[13px]">
            {checked.map((c) => (
              <li key={c.index} className="rounded-md border border-line px-3 py-2">
                <b>
                  Event {c.index + 1}
                  {c.eventId ? ` (${c.eventId})` : ''}: {c.status === 'rejected' ? 'would be refused' : 'would be accepted'}
                </b>
                {c.diagnostics.length ? (
                  <ul className="mt-1 list-disc pl-5">
                    {c.diagnostics.map((d) => (
                      <li key={d.code} className={d.level === 'error' ? 'text-danger' : d.level === 'warning' ? '' : 'text-mute'}>
                        {d.message}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-mute">Nothing to fix.</p>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </Section>
    </>
  );
}
