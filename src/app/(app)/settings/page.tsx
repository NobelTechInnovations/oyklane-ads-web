'use client';

import { useEffect, useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { useConnections } from '@/api/connections';
import { shortDate } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import type { Asset, BusinessProfile, Connection } from '@/api/types';
import { MediaPicker } from '@/components/media-picker';
import { Banner, Button, Field, PageHeader, Section, Status, TextInput } from '@/ui';

function Row(props: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 py-1 text-[13px]">
      <span className="w-32 flex-none text-mute">{props.label}</span>
      <span className="min-w-0 break-words">{props.children}</span>
    </div>
  );
}

function MetaSteps({ partnerId }: { partnerId: string | null }) {
  return (
    <ol className="mb-3 list-decimal space-y-1 pl-5 text-[13px]">
      <li>
        In Meta Business Suite, open <b>Settings ▸ Users ▸ Partners</b> and choose <b>Add ▸ Give a partner access to your assets</b>.
      </li>
      <li>
        Enter Oyklane&apos;s Business ID{partnerId ? <b className="tabular-nums"> {partnerId}</b> : null}.
      </li>
      <li>Choose your ad account and your Facebook Page, turn on <b>Full control</b> for each, and save.</li>
      <li>Enter their IDs below and press Connect.</li>
    </ol>
  );
}

function GoogleSteps({ partnerId }: { partnerId: string | null }) {
  return (
    <ol className="mb-3 list-decimal space-y-1 pl-5 text-[13px]">
      <li>Copy your customer ID from the top of Google Ads (like 123-456-7890).</li>
      <li>Enter it below and press Send request.</li>
      <li>
        In Google Ads, open <b>Admin ▸ Access and security ▸ Managers</b> and accept the request from Oyklane
        {partnerId ? (
          <>
            {' '}
            (manager account <b className="tabular-nums">{partnerId}</b>)
          </>
        ) : null}
        .
      </li>
      <li>Come back here and press Check again.</li>
    </ol>
  );
}

/** Sellers share their own account in the network, then enter its id (and Page, for Meta). */
function DirectForm(props: { connection: Connection; onDone: (c: Connection) => void }) {
  const { accountId, canEdit } = useAccount();
  const c = props.connection;
  const [adAccountId, setAdAccountId] = useState(c.account?.id ?? '');
  const [pageId, setPageId] = useState(c.page?.id ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const google = c.networkKey === 'google';

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const updated = await unwrap<Connection>(
        api.POST('/v1/ad-accounts/{accountId}/connections/{networkKey}', {
          params: { path: { accountId, networkKey: c.networkKey as 'meta' | 'google' } },
          body: { adAccountId, pageId: c.needsPage ? pageId : null },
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
      {google ? <GoogleSteps partnerId={c.partnerId} /> : <MetaSteps partnerId={c.partnerId} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label={google ? 'Google Ads customer ID' : 'Ad account ID'}
          htmlFor={`${c.networkKey}-account`}
          hint={google ? 'At the top of Google Ads, e.g. 123-456-7890.' : "In Meta Ads Manager's account menu, e.g. 1234567890."}
        >
          <TextInput id={`${c.networkKey}-account`} value={adAccountId} onChange={(e) => setAdAccountId(e.target.value)} disabled={!canEdit} />
        </Field>
        {c.needsPage ? (
          <Field label="Facebook Page ID" htmlFor="meta-page" hint="On your Page: About ▸ Page transparency.">
            <TextInput id="meta-page" value={pageId} onChange={(e) => setPageId(e.target.value)} disabled={!canEdit} />
          </Field>
        ) : null}
      </div>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <Button type="submit" variant="primary" disabled={!canEdit || saving || !adAccountId.trim() || (c.needsPage && !pageId.trim())}>
        {saving ? `Checking with ${google ? 'Google' : 'Meta'}…` : google ? (c.account ? 'Save and send again' : 'Send request') : c.account ? 'Save and check again' : 'Connect'}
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
            <Row label={c.networkKey === 'google' ? 'Google Ads account' : 'Ad account'}>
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
          {c.networkKey === 'meta' ? (
            <Row label="Instagram">{c.instagramId ? 'Linked to the Page' : 'Not linked: Instagram ads use the Page name and picture'}</Row>
          ) : null}
          {c.checkedAt ? <Row label="Last checked">{shortDate(c.checkedAt)}</Row> : null}
        </div>
      ) : null}
      {c.via === 'direct' ? <DirectForm connection={c} onDone={props.onDone} /> : null}
    </div>
  );
}

/** The business name and logo Google shows in every ad. */
function BusinessDetails() {
  const { accountId, canEdit } = useAccount();
  const [name, setName] = useState('');
  const [logo, setLogo] = useState<Asset[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    unwrap<BusinessProfile>(api.GET('/v1/ad-accounts/{accountId}/profile', { params: { path: { accountId } } }))
      .then(async (profile) => {
        setName(profile.businessName ?? '');
        if (profile.logoAssetId) {
          const asset = await unwrap<Asset>(
            api.GET('/v1/ad-accounts/{accountId}/assets/{id}', { params: { path: { accountId, id: profile.logoAssetId } } }),
          ).catch(() => null);
          if (asset) setLogo([asset]);
        }
      })
      .catch((caught) => setError(errorText(caught)))
      .finally(() => setLoaded(true));
  }, [accountId]);

  const save = async () => {
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      await unwrap(
        api.PUT('/v1/ad-accounts/{accountId}/profile', {
          params: { path: { accountId } },
          body: { businessName: name.trim() || null, logoAssetId: logo[0]?.id ?? null },
        }),
      );
      setSaved(true);
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section title="Business details" hint="Shown in Google ads. Your logo is the square crop of the image you choose.">
      {!loaded ? <p className="text-[13px] text-mute">Loading…</p> : null}
      <Field label="Business name" htmlFor="business-name" hint={`${name.length} of 25 characters`}>
        <TextInput id="business-name" value={name} maxLength={25} onChange={(e) => setName(e.target.value)} disabled={!canEdit} className="max-w-80" />
      </Field>
      <Field label="Logo">
        <MediaPicker accountId={accountId} selected={logo} max={1} onChange={setLogo} />
      </Field>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {saved ? <Banner tone="ok">Saved.</Banner> : null}
      <Button variant="primary" onClick={() => void save()} disabled={!canEdit || saving}>
        {saving ? 'Saving…' : 'Save'}
      </Button>
    </Section>
  );
}

export default function SettingsPage() {
  const { items, error, checking, check, replace } = useConnections();
  return (
    <>
      <PageHeader title="Settings" subtitle="Where your ads can run." />
      <Section
        title="Connections"
        hint="Oyklane publishes for you as a partner or manager on your own accounts. Your card stays with each network, which bills you directly."
      >
        {error ? <Banner tone="danger">{error}</Banner> : null}
        {items === null ? <p className="text-[13px] text-mute">Loading…</p> : null}
        {(items ?? []).map((connection) => (
          <ConnectionCard key={connection.networkKey} connection={connection} checking={checking} onCheck={() => void check()} onDone={replace} />
        ))}
        <p className="mt-2 text-[12px] text-mute">Oyklane&apos;s own ad network will appear here as it opens.</p>
      </Section>
      <BusinessDetails />
    </>
  );
}
