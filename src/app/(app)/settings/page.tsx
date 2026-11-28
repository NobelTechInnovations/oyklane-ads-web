'use client';

import { useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { useConnections } from '@/api/connections';
import { shortDate } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import type { Connection } from '@/api/types';
import { Banner, Button, Field, PageHeader, Section, Status, TextInput } from '@/ui';

function Row(props: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-1 text-[13px]">
      <span className="w-32 flex-none text-mute">{props.label}</span>
      <span className="min-w-0 break-words">{props.children}</span>
    </div>
  );
}

/** Sellers not on Oyklane: share access in Meta Business Suite, then enter the two ids. */
function DirectForm(props: { connection: Connection; onDone: (c: Connection) => void }) {
  const { accountId, canEdit } = useAccount();
  const [adAccountId, setAdAccountId] = useState(props.connection.account?.id ?? '');
  const [pageId, setPageId] = useState(props.connection.page?.id ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const businessId = props.connection.partnerBusinessId;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const updated = await unwrap<Connection>(
        api.POST('/v1/ad-accounts/{accountId}/connections/meta', {
          params: { path: { accountId } },
          body: { adAccountId, pageId },
        }),
      );
      props.onDone(updated);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-3 border-t border-line pt-3">
      <ol className="mb-3 list-decimal space-y-1 pl-5 text-[13px]">
        <li>
          In Meta Business Suite, open <b>Settings ▸ Users ▸ Partners</b> and choose <b>Add ▸ Give a partner access to your assets</b>.
        </li>
        <li>
          Enter Oyklane&apos;s Business ID{businessId ? (
            <>
              {' '}
              <b className="tabular-nums">{businessId}</b>
            </>
          ) : null}
          .
        </li>
        <li>
          Choose your ad account and your Facebook Page, turn on <b>Full control</b> for each, and save.
        </li>
        <li>Enter their IDs below and press Connect.</li>
      </ol>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Ad account ID" htmlFor="meta-ad-account" hint="In Meta Ads Manager's account menu, e.g. 1234567890.">
          <TextInput id="meta-ad-account" value={adAccountId} onChange={(e) => setAdAccountId(e.target.value)} disabled={!canEdit} />
        </Field>
        <Field label="Facebook Page ID" htmlFor="meta-page" hint="On your Page: About ▸ Page transparency.">
          <TextInput id="meta-page" value={pageId} onChange={(e) => setPageId(e.target.value)} disabled={!canEdit} />
        </Field>
      </div>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <Button type="submit" variant="primary" disabled={!canEdit || saving || !adAccountId.trim() || !pageId.trim()}>
        {saving ? 'Checking with Meta…' : props.connection.account ? 'Save and check again' : 'Connect'}
      </Button>
    </form>
  );
}

function ConnectionCard(props: { connection: Connection; checking: boolean; onCheck: () => void; onDone: (c: Connection) => void }) {
  const c = props.connection;
  const tone = c.ready ? 'ok' : c.summary === 'Action needed' ? 'warn' : 'idle';
  return (
    <div className="border-b border-line py-3 last:border-0">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[14px] font-semibold">{c.name}</div>
          <Status tone={tone}>{c.summary}</Status>
        </div>
        {c.via !== 'built_in' ? (
          <div className="flex gap-2">
            {c.via === 'oyklane' && c.setupUrl && !c.ready ? (
              <a href={c.setupUrl} target="_blank" rel="noreferrer" className="rounded-md bg-brand px-3 py-1.5 text-[13px] font-semibold text-white hover:bg-brand-dark">
                Set up in Oyklane
              </a>
            ) : null}
            <Button onClick={props.onCheck} disabled={props.checking}>
              {props.checking ? 'Checking…' : 'Check again'}
            </Button>
          </div>
        ) : null}
      </div>
      {c.action ? <p className="mt-2 text-[13px]">{c.action}</p> : null}
      {c.account || c.page ? (
        <div className="mt-2">
          {c.account ? (
            <Row label="Ad account">
              {c.account.name ? `${c.account.name} · ` : ''}
              <span className="tabular-nums">{c.account.id}</span>
              {c.account.currency ? ` · ${c.account.currency}` : ''}
              {c.account.timezone ? ` · ${c.account.timezone}` : ''}
            </Row>
          ) : null}
          {c.page ? (
            <Row label="Facebook Page">
              {c.page.name ?? c.page.id} {c.page.ready ? '' : '(no access to advertise yet)'}
            </Row>
          ) : null}
          <Row label="Instagram">{c.instagramId ? 'Linked to the Page' : 'Not linked: Instagram ads use the Page name and picture'}</Row>
          {c.checkedAt ? <Row label="Last checked">{shortDate(c.checkedAt)}</Row> : null}
        </div>
      ) : null}
      {c.via === 'direct' ? <DirectForm connection={c} onDone={props.onDone} /> : null}
    </div>
  );
}

export default function SettingsPage() {
  const { items, error, checking, check, replace } = useConnections();
  return (
    <>
      <PageHeader title="Settings" subtitle="Where your ads can run." />
      <Section
        title="Connections"
        hint="Oyklane publishes for you as a partner on your own accounts. Your card stays with each network, which bills you directly."
      >
        {error ? <Banner tone="danger">{error}</Banner> : null}
        {items === null ? <p className="text-[13px] text-mute">Loading…</p> : null}
        {(items ?? []).map((connection) => (
          <ConnectionCard key={connection.networkKey} connection={connection} checking={checking} onCheck={() => void check()} onDone={replace} />
        ))}
        <p className="mt-2 text-[12px] text-mute">Google and Oyklane&apos;s own ad network will appear here as they open.</p>
      </Section>
    </>
  );
}
