'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useAccount, useCurrency } from '@/api/account';
import { api } from '@/api/client';
import { useConnections } from '@/api/connections';
import { microsToInput, money, shortDate, toMicros } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import type { Asset, BusinessProfile, Connection, SignInChoice } from '@/api/types';
import { MediaPicker } from '@/components/media-picker';
import { OnlinePayments, PAYMENT_RETURNS, PayDialog, usePaymentOptions } from '@/components/online-payment';
import type { PaymentOptions } from '@/components/online-payment';
import { Banner, Button, Field, PageHeader, RadioOption, Section, Select, Status, TextInput, Toggle } from '@/ui';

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

/** What a network's return to Settings means, in words (Google and Amazon sign in the same way). */
const returns = (network: string): Record<string, { tone: 'ok' | 'info' | 'danger'; text: string }> => ({
  connected: { tone: 'ok', text: `${network} is connected.` },
  choose: { tone: 'info', text: `Signed in with ${network}. Choose the account to advertise with.` },
  no_accounts: {
    tone: 'danger',
    text:
      network === 'Amazon'
        ? 'This Amazon login has no advertising account in that region. Register at advertising.amazon.com, or choose another region.'
        : 'This Google login has no active Google Ads account. Create one at ads.google.com, or sign in with another login.',
  },
  no_access: { tone: 'danger', text: `${network} didn't give Oyklane lasting access. Sign in again and allow every permission asked for.` },
  cancelled: { tone: 'info', text: `${network} sign-in was cancelled.` },
  expired: { tone: 'danger', text: `That sign-in link expired. Press Continue with ${network} again.` },
  failed: { tone: 'danger', text: `${network} sign-in didn't finish. Try again in a minute.` },
});

const AMAZON_REGIONS = {
  NA: 'North America (US, Canada, Mexico, Brazil)',
  EU: 'Europe, India and the Middle East',
  FE: 'Japan, Australia and Singapore',
} as const;

/** "Continue with Google" (or Amazon), then the account to advertise with. */
function SignInConnect(props: { connection: Connection; onDone: (c: Connection) => void }) {
  const { accountId, canEdit } = useAccount();
  const c = props.connection;
  const amazon = c.networkKey === 'amazon';
  const network = amazon ? 'Amazon' : 'Google';
  const [region, setRegion] = useState<keyof typeof AMAZON_REGIONS>('NA');
  const [signedIn, setSignedIn] = useState<{ email: string | null; accounts: SignInChoice[] } | null>(null);
  const [choice, setChoice] = useState(c.account?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const path = { params: { path: { accountId, networkKey: c.networkKey as 'google' | 'amazon' } } };

  useEffect(() => {
    unwrap<{ email: string | null; accounts: SignInChoice[] }>(api.GET('/v1/ad-accounts/{accountId}/connections/{networkKey}/accounts', path))
      .then((r) => {
        setSignedIn(r);
        if (!choice && r.accounts.length === 1) setChoice(r.accounts[0]!.id);
      })
      .catch((caught) => setError(errorText(caught)));
    // Loads once per card.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, c.ready]);

  const signIn = async () => {
    setBusy(true);
    setError('');
    try {
      const { url } = await unwrap<{ url: string }>(
        api.POST('/v1/ad-accounts/{accountId}/connections/{networkKey}/sign-in', {
          params: { ...path.params, query: amazon ? { region } : {} },
        }),
      );
      window.location.assign(url);
    } catch (caught) {
      setError(errorText(caught));
      setBusy(false);
    }
  };
  const use = async () => {
    setBusy(true);
    setError('');
    try {
      props.onDone(
        await unwrap<Connection>(
          api.POST('/v1/ad-accounts/{accountId}/connections/{networkKey}', {
            params: { path: { accountId, networkKey: c.networkKey as 'google' | 'amazon' } },
            body: { adAccountId: choice, pageId: null },
          }),
        ),
      );
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };
  const signOut = async () => {
    setBusy(true);
    try {
      await unwrap(api.POST('/v1/ad-accounts/{accountId}/connections/{networkKey}/sign-out', path));
      setSignedIn({ email: null, accounts: [] });
      props.onDone({ ...c, ready: false, summary: 'Not connected', action: `Sign in with ${network} and choose the account to advertise with.`, account: null });
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };

  const accounts = signedIn?.accounts ?? [];
  return (
    <div className="mt-3 border-t border-line pt-3">
      {signedIn?.email ? (
        <p className="mb-2 text-[13px]">
          Signed in with {network} as <b>{signedIn.email}</b>.{' '}
          {canEdit ? (
            <button type="button" onClick={() => void signOut()} className="cursor-pointer text-[12px] font-semibold text-brand" disabled={busy}>
              Sign out
            </button>
          ) : null}
        </p>
      ) : null}
      {!c.ready && accounts.length > 1 ? (
        <div className="mb-3 max-w-xl space-y-1">
          {accounts.map((a) => (
            <RadioOption
              key={a.id}
              name="google-account"
              value={a.id}
              title={amazon ? a.name : `${a.name} · ${a.id.replace(/(\d{3})(\d{3})(\d{4})/, '$1-$2-$3')}`}
              hint={`${a.currency} · ${a.timezone}${a.via && !amazon ? ' · through your manager account' : ''}${a.test ? ' · test account' : ''}`}
              checked={choice === a.id}
              onChange={() => setChoice(a.id)}
            />
          ))}
        </div>
      ) : null}
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <div className="flex flex-wrap gap-2">
        {!c.ready && accounts.length > 0 ? (
          <Button variant="primary" onClick={() => void use()} disabled={!canEdit || busy || !choice}>
            {busy ? `Checking with ${network}…` : 'Use this account'}
          </Button>
        ) : null}
        {amazon && !c.ready ? (
          <Select aria-label="Where you sell on Amazon" className="max-w-80" value={region} onChange={(e) => setRegion(e.target.value as keyof typeof AMAZON_REGIONS)}>
            {Object.entries(AMAZON_REGIONS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        ) : null}
        {!signedIn?.email || c.summary !== 'Connected' ? (
          <Button variant={accounts.length > 0 && !c.ready ? 'secondary' : 'primary'} onClick={() => void signIn()} disabled={!canEdit || busy}>
            {signedIn?.email || (amazon && accounts.length > 0) ? `Sign in with another ${network} login` : `Continue with ${network}`}
          </Button>
        ) : null}
      </div>
      <p className="mt-2 text-[12px] text-mute">
        {amazon
          ? 'Oyklane only manages Sponsored Products in the marketplace you choose. Amazon bills that account directly. You can sign out here at any time.'
          : 'Oyklane only manages ads in the account you choose. Google bills that account directly. You can sign out here, or remove Oyklane from your Google account at any time.'}
      </p>
    </div>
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
      <MetaSteps partnerId={c.partnerId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Ad account ID"
          htmlFor={`${c.networkKey}-account`}
          hint="In Meta Ads Manager's account menu, e.g. 1234567890."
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
        {saving ? 'Checking with Meta…' : c.account ? 'Save and check again' : 'Connect'}
      </Button>
    </form>
  );
}

/** "Let Oyklane run it": the network in an Oyklane-owned account, paid from the wallet. */
function Managed(props: { connection: Connection; onChanged: () => void }) {
  const { accountId, canEdit } = useAccount();
  const c = props.connection;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const path = { params: { path: { accountId, networkKey: c.networkKey as 'google' | 'meta' } } };
  const change = async (on: boolean) => {
    setBusy(true);
    setError('');
    try {
      if (on) await unwrap(api.POST('/v1/ad-accounts/{accountId}/connections/{networkKey}/managed', path));
      else await unwrap(api.DELETE('/v1/ad-accounts/{accountId}/connections/{networkKey}/managed', path));
      props.onChanged();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  if (!canEdit) return null;
  return (
    <div className="mt-3 rounded-md border border-dashed border-line px-3 py-2.5">
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {c.via === 'managed' ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span>Oyklane runs your {c.name.split(' (')[0]} ads in its own account. Spend and a service fee come out of your wallet.</span>
          <Button size="sm" disabled={busy} onClick={() => void change(false)}>
            Stop
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
          <span>No account of your own? Oyklane can run it for you in its own account, paid from your wallet.</span>
          <Button size="sm" disabled={busy} onClick={() => void change(true)}>
            {busy ? 'Setting up…' : 'Let Oyklane run it'}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Settings ▸ Wallet: prepaid money for managed advertising. */
function WalletSection({ payments }: { payments: PaymentOptions | null }) {
  const { accountId, canEdit } = useAccount();
  const [adding, setAdding] = useState(false);
  const [wallet, setWallet] = useState<{
    balance: string;
    currency: string;
    feePercent: number;
    managed: string[];
    paused: boolean;
    entries: { id: string; kind: string; amount: string; currency: string; networkKey: string | null; day: string | null; reference: string | null; createdAt: string }[];
  } | null>(null);
  useEffect(() => {
    unwrap<NonNullable<typeof wallet>>(api.GET('/v1/ad-accounts/{accountId}/wallet', { params: { path: { accountId } } }))
      .then(setWallet)
      .catch(() => setWallet(null));
  }, [accountId]);
  if (!wallet || (wallet.managed.length === 0 && wallet.entries.length === 0)) return null;
  const WORDS: Record<string, string> = { top_up: 'Money added', spend: 'Ad spend', fee: 'Service fee', adjustment: 'Correction' };
  const online = Boolean(payments?.available && canEdit);
  return (
    <Section
      id="wallet"
      title="Wallet"
      hint={`Managed advertising is paid from here: each day's spend plus a ${wallet.feePercent}% service fee.`}
      actions={
        online ? (
          <Button variant="primary" onClick={() => setAdding(true)}>
            Add money
          </Button>
        ) : undefined
      }
    >
      {wallet.paused ? <Banner tone="danger">Your wallet is empty, so managed ads are paused. They start again as soon as money is added.</Banner> : null}
      <p className="text-[22px] font-semibold tabular-nums">{money(wallet.balance, wallet.currency)}</p>
      <p className="mb-3 text-[12px] text-mute">
        {online
          ? 'Add money by card, UPI or net banking through PayU: it shows here as soon as PayU confirms it. You can also send a bank transfer with your account name as the reference and email us the details.'
          : 'To add money, send a bank transfer to Oyklane with your account name as the reference and email us the transfer details. It shows here once received, usually within a working day.'}
      </p>
      {wallet.entries.length ? (
        <DataTableLite
          rows={wallet.entries.slice(0, 30).map((e) => [
            shortDate(e.createdAt),
            `${WORDS[e.kind] ?? e.kind}${e.networkKey ? ` · ${e.networkKey}` : ''}${e.day ? ` · ${e.day}` : ''}${e.reference ? ` · ${e.reference}` : ''}`,
            money(e.amount, e.currency),
          ])}
        />
      ) : null}
      {adding && payments ? <PayDialog accountId={accountId} options={payments} onClose={() => setAdding(false)} /> : null}
    </Section>
  );
}

function DataTableLite(props: { rows: string[][] }) {
  return (
    <table className="w-full max-w-2xl text-[13px]">
      <tbody>
        {props.rows.map((r, i) => (
          <tr key={i} className="border-t border-line">
            <td className="py-1.5 pr-3 text-mute">{r[0]}</td>
            <td className="py-1.5 pr-3">{r[1]}</td>
            <td className="py-1.5 text-right tabular-nums">{r[2]}</td>
          </tr>
        ))}
      </tbody>
    </table>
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
            <Row label={c.networkKey === 'google' ? 'Google Ads account' : c.networkKey === 'amazon' ? 'Amazon marketplace' : 'Ad account'}>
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
      {c.via === 'direct' && c.signIn ? <SignInConnect connection={c} onDone={props.onDone} /> : null}
      {c.via === 'direct' && !c.signIn ? <DirectForm connection={c} onDone={props.onDone} /> : null}
      {(c.networkKey === 'google' || c.networkKey === 'meta') && (c.via === 'managed' || !c.ready) ? (
        <Managed connection={c} onChanged={props.onCheck} />
      ) : null}
    </div>
  );
}

interface Billing {
  network: { creditLimit: string; used: string; currency: string };
  invoices: { id: string; month: string; amount: string; currency: string; status: 'open' | 'paid'; issuedAt: string; dueAt: string }[];
}

/** Oyklane's own network is invoiced monthly, up to a credit limit. Meta and Google bill you directly. */
function NetworkBilling({ payments }: { payments: PaymentOptions | null }) {
  const { accountId, canEdit } = useAccount();
  const [billing, setBilling] = useState<Billing | null>(null);
  const [paying, setPaying] = useState<Billing['invoices'][number] | null>(null);
  useEffect(() => {
    unwrap<Billing>(api.GET('/v1/ad-accounts/{accountId}/billing', { params: { path: { accountId } } }))
      .then(setBilling)
      .catch(() => setBilling(null));
  }, [accountId]);
  if (!billing) return null;
  const { creditLimit, used, currency } = billing.network;
  const left = BigInt(creditLimit) - BigInt(used);
  const online = Boolean(payments?.available && canEdit);
  // A payment PayU is still confirming: no second "Pay" for that invoice meanwhile.
  const confirming = new Set((payments?.items ?? []).filter((p) => p.status === 'pending' && p.invoiceId).map((p) => p.invoiceId));
  return (
    <Section id="billing" title="Billing for the Oyklane network" hint="Ads on the Oyklane network are invoiced on the 1st of each month. Meta and Google bill your card with them directly.">
      <div className="grid gap-2 sm:grid-cols-3">
        <Row label="Credit limit">{money(creditLimit, currency)}</Row>
        <Row label="Used">{money(used, currency)}</Row>
        <Row label="Available">{money((left > BigInt(0) ? left : BigInt(0)).toString(), currency)}</Row>
      </div>
      {billing.invoices.some((i) => i.status === 'open' && new Date(i.dueAt).getTime() < Date.now()) ? (
        <Banner tone="danger">An invoice is overdue, so your ads on the Oyklane network are paused. They start again once it is paid.</Banner>
      ) : left <= BigInt(0) ? (
        <Banner tone="danger">
          {online
            ? 'Your ads on the Oyklane network are paused until the open invoice is paid. Pay it below, or contact Oyklane support to raise the limit.'
            : 'Your ads on the Oyklane network are paused until the open invoice is paid. Contact Oyklane support to pay or raise the limit.'}
        </Banner>
      ) : null}
      {billing.invoices.length ? (
        <table className="mt-2 w-full text-[13px]">
          <thead>
            <tr className="border-b border-line text-left text-mute">
              <th className="py-1.5 font-medium">Month</th>
              <th className="py-1.5 font-medium">Amount</th>
              <th className="py-1.5 font-medium">Due</th>
              <th className="py-1.5 font-medium">Status</th>
              {online ? <th className="py-1.5" /> : null}
            </tr>
          </thead>
          <tbody>
            {billing.invoices.map((i) => (
              <tr key={i.id} className="border-b border-line last:border-0">
                <td className="py-1.5">{new Date(`${i.month}-01T00:00:00Z`).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })}</td>
                <td className="py-1.5">{money(i.amount, i.currency)}</td>
                <td className="py-1.5">{shortDate(i.dueAt)}</td>
                <td className="py-1.5">
                  {i.status === 'paid' ? (
                    <Status tone="ok">Paid</Status>
                  ) : new Date(i.dueAt).getTime() < Date.now() ? (
                    <Status tone="danger">Overdue</Status>
                  ) : (
                    <Status tone="warn">Open</Status>
                  )}
                </td>
                {online ? (
                  <td className="py-1.5 text-right">
                    {i.status === 'open' && confirming.has(i.id) ? (
                      <span className="text-[12px] text-mute">Confirming payment…</span>
                    ) : i.status === 'open' ? (
                      <Button size="sm" variant="primary" onClick={() => setPaying(i)}>
                        Pay invoice
                      </Button>
                    ) : null}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="mt-2 text-[13px] text-mute">No invoices yet.</p>
      )}
      {paying && payments ? <PayDialog accountId={accountId} options={payments} invoice={paying} onClose={() => setPaying(null)} /> : null}
    </Section>
  );
}

/** The business name and logo Google shows in every ad. */
const CATEGORIES: Record<string, string> = {
  fashion: 'Clothing and fashion',
  beauty: 'Beauty and personal care',
  jewellery: 'Jewellery and accessories',
  electronics: 'Electronics',
  home: 'Home and furniture',
  food: 'Food and drink',
  health: 'Health and wellness',
  baby_kids: 'Baby and kids',
  sports: 'Sports and outdoors',
  books_media: 'Books, music and media',
  travel: 'Travel',
  finance: 'Finance and insurance',
  education: 'Education',
  automotive: 'Cars and vehicles',
  services: 'Services',
  other: 'Something else',
};

function BusinessDetails() {
  const { accountId, canEdit } = useAccount();
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [logo, setLogo] = useState<Asset[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    unwrap<BusinessProfile>(api.GET('/v1/ad-accounts/{accountId}/profile', { params: { path: { accountId } } }))
      .then(async (profile) => {
        setName(profile.businessName ?? '');
        setCategory(profile.category ?? '');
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
          body: {
            businessName: name.trim() || null,
            logoAssetId: logo[0]?.id ?? null,
            category: (category || null) as never,
          },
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
      <Field label="What you sell" htmlFor="business-category" hint="Stores that carry ads can choose not to show some kinds of business.">
        <Select id="business-category" className="max-w-80" value={category} disabled={!canEdit} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Choose…</option>
          {Object.entries(CATEGORIES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {saved ? <Banner tone="ok">Saved.</Banner> : null}
      <Button variant="primary" onClick={() => void save()} disabled={!canEdit || saving}>
        {saving ? 'Saving…' : 'Save'}
      </Button>
    </Section>
  );
}

function Returned() {
  const params = useSearchParams();
  const result = params.get('payment')
    ? PAYMENT_RETURNS[params.get('payment')!]
    : params.get('amazon')
      ? returns('Amazon')[params.get('amazon')!]
      : returns('Google')[params.get('google') ?? ''];
  return result ? <Banner tone={result.tone}>{result.text}</Banner> : null;
}

export default function SettingsPage() {
  const { items, error, checking, check, replace } = useConnections();
  const { accountId } = useAccount();
  const payments = usePaymentOptions(accountId);
  return (
    <>
      <PageHeader title="Settings" subtitle="Where your ads can run." />
      <Suspense fallback={null}>
        <Returned />
      </Suspense>
      <Section
        title="Connections"
        hint="Oyklane publishes for you as a partner or manager on your own accounts. Your card stays with each network, which bills you directly."
      >
        {error ? <Banner tone="danger">{error}</Banner> : null}
        {items === null ? <p className="text-[13px] text-mute">Loading…</p> : null}
        {(items ?? []).map((connection) => (
          <ConnectionCard key={connection.networkKey} connection={connection} checking={checking} onCheck={() => void check()} onDone={replace} />
        ))}
        <p className="mt-2 text-[12px] text-mute">The Oyklane network needs no connection. Most ads pass Oyklane's automatic checks and go live at once; ads about sensitive topics are checked by Oyklane staff first. Ads show on Oyklane stores, the Oykloom marketplace and partner websites. Invoiced monthly.</p>
      </Section>
      <BusinessDetails />
      <WalletSection payments={payments} />
      <NetworkBilling payments={payments} />
      <OnlinePayments options={payments} />
      <ProfitSettings />
      <Notifications />
    </>
  );
}

/** Settings ▸ Notifications: the Monday summary email to owners and admins. */
function Notifications() {
  const { accountId, canEdit } = useAccount();
  const [on, setOn] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    unwrap<{ weeklySummary: boolean }>(api.GET('/v1/ad-accounts/{accountId}/notifications', { params: { path: { accountId } } }))
      .then((r) => setOn(r.weeklySummary))
      .catch((e) => setError(errorText(e)));
  }, [accountId]);
  const change = async (next: boolean) => {
    setError('');
    try {
      const r = await unwrap<{ weeklySummary: boolean }>(
        api.PUT('/v1/ad-accounts/{accountId}/notifications', { params: { path: { accountId } }, body: { weeklySummary: next } }),
      );
      setOn(r.weeklySummary);
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <Section id="notifications" title="Notifications" hint="Alerts (an ad refused, credit used up, the tag silent) are always emailed to owners and admins.">
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {on === null ? (
        <p className="text-[13px] text-mute">Loading…</p>
      ) : (
        <Toggle label="Monday summary: last week's spend, results and best campaigns" checked={on} disabled={!canEdit} onChange={(next) => void change(next)} />
      )}
    </Section>
  );
}

interface Economics {
  saved: {
    averageOrderValue: string | null;
    productCostPercent: number;
    shippingPerOrder: string;
    paymentFeePercent: number;
    returnLossPercent: number;
  } | null;
  orderValue: string | null;
  orderValueFrom: 'entered' | 'sales' | null;
  profitPerOrder: number | null;
  breakevenRoas: number | null;
  realRoas: number | null;
}

/**
 * Settings ▸ Profit: the seller's margins give the break-even ROAS. Recommendations never suggest
 * a bigger budget while the real ROAS is under it.
 */
function ProfitSettings() {
  const { accountId, canEdit } = useAccount();
  const currency = useCurrency();
  const [data, setData] = useState<Economics | null>(null);
  const [form, setForm] = useState({ orderValue: '', productCost: '', shipping: '', paymentFee: '', returns: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const path = { params: { path: { accountId } } };

  const fill = (e: Economics) => {
    setData(e);
    setForm({
      orderValue: microsToInput(e.saved?.averageOrderValue ?? null),
      productCost: e.saved ? String(e.saved.productCostPercent) : '',
      shipping: e.saved ? microsToInput(e.saved.shippingPerOrder) : '',
      paymentFee: e.saved ? String(e.saved.paymentFeePercent) : '',
      returns: e.saved ? String(e.saved.returnLossPercent) : '',
    });
  };

  useEffect(() => {
    unwrap<Economics>(api.GET('/v1/ad-accounts/{accountId}/economics', { params: { path: { accountId } } }))
      .then(fill)
      .catch((e) => setError(errorText(e)));
  }, [accountId]);

  const percent = (value: string) => {
    const n = Number(value.trim() || '0');
    return Number.isFinite(n) ? n : NaN;
  };

  const save = async () => {
    setError('');
    setSaved(false);
    const orderValue = form.orderValue.trim() ? toMicros(form.orderValue) : null;
    const shipping = toMicros(form.shipping.trim() || '0');
    const numbers = [percent(form.productCost), percent(form.paymentFee), percent(form.returns)];
    if ((form.orderValue.trim() && !orderValue) || !shipping || numbers.some((n) => Number.isNaN(n))) {
      setError('Enter amounts and percentages as plain numbers.');
      return;
    }
    setBusy(true);
    try {
      fill(
        await unwrap<Economics>(
          api.PUT('/v1/ad-accounts/{accountId}/economics', {
            ...path,
            body: {
              averageOrderValue: orderValue,
              productCostPercent: numbers[0]!,
              shippingPerOrder: shipping,
              paymentFeePercent: numbers[1]!,
              returnLossPercent: numbers[2]!,
            },
          }),
        ),
      );
      setSaved(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const roas = (n: number | null) => (n === null ? '—' : n.toFixed(2));

  return (
    <Section
      id="profit"
      title="Profit"
      hint="Your costs per order give the ROAS you need to break even. Budget raises are not suggested while you are below it."
    >
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {saved ? <Banner tone="ok">Saved.</Banner> : null}
      {data === null && !error ? <p className="text-[13px] text-mute">Loading…</p> : null}
      {data ? (
        <>
          <div className="grid gap-x-3 sm:grid-cols-3">
            <Field
              label="Order value"
              htmlFor="profit-aov"
              hint={data.orderValueFrom === 'sales' && !form.orderValue ? `From your sales: ${money(data.orderValue, currency)}` : 'What a customer pays, after discounts. Leave empty to use your sales.'}
            >
              <TextInput id="profit-aov" inputMode="decimal" value={form.orderValue} disabled={!canEdit} onChange={set('orderValue')} />
            </Field>
            <Field label="Product cost (% of order value)" htmlFor="profit-cost">
              <TextInput id="profit-cost" inputMode="decimal" value={form.productCost} disabled={!canEdit} onChange={set('productCost')} />
            </Field>
            <Field label="Shipping and packing per order" htmlFor="profit-shipping">
              <TextInput id="profit-shipping" inputMode="decimal" value={form.shipping} disabled={!canEdit} onChange={set('shipping')} />
            </Field>
            <Field label="Payment and cash-on-delivery fees (%)" htmlFor="profit-fees">
              <TextInput id="profit-fees" inputMode="decimal" value={form.paymentFee} disabled={!canEdit} onChange={set('paymentFee')} />
            </Field>
            <Field label="Lost to returns and failed deliveries (%)" htmlFor="profit-returns">
              <TextInput id="profit-returns" inputMode="decimal" value={form.returns} disabled={!canEdit} onChange={set('returns')} />
            </Field>
          </div>
          {canEdit ? (
            <Button variant="primary" disabled={busy} onClick={() => void save()}>
              {busy ? 'Saving…' : 'Save'}
            </Button>
          ) : null}
          <dl className="mt-3 grid grid-cols-3 gap-3 border-t border-line pt-3 text-[13px]">
            <div>
              <dt className="text-[12px] text-mute">Profit per order before ads</dt>
              <dd className="font-semibold tabular-nums">{data.profitPerOrder === null ? '—' : money(String(Math.round(data.profitPerOrder * 1_000_000)), currency)}</dd>
            </div>
            <div>
              <dt className="text-[12px] text-mute">Break-even ROAS</dt>
              <dd className="font-semibold tabular-nums">{roas(data.breakevenRoas)}</dd>
            </div>
            <div>
              <dt className="text-[12px] text-mute">Real ROAS, last 30 days</dt>
              <dd className="font-semibold tabular-nums">{roas(data.realRoas)}</dd>
            </div>
          </dl>
          <p className="mt-2 text-[12px] text-mute">Real ROAS is the money from sales Oyklane saw on your website or store, divided by what you spent.</p>
        </>
      ) : null}
    </Section>
  );
}
