'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { count, money } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import { Banner, Button, Section, Tabs } from '@/ui';
import { useUrlState } from '@/ui/url-state';
import { BasisLine, EarlySignal } from './knowledge-basis';
import type { KnowledgeRef } from './knowledge-basis';

type Action =
  | { type: 'set_budget'; adSetId: string; budget: string }
  | { type: 'pause'; level: 'ad_set' | 'ad'; id: string }
  | { type: 'set_split'; adSetId: string; split: Record<string, number> }
  /** A target return in millionths of the ratio (400% is "4000000"). */
  | { type: 'set_bid'; adSetId: string; bidAmount: string }
  | { type: 'open'; href: string };

interface Totals {
  spend: string;
  clicks: number;
  impressions: number;
  conversions: number;
}

interface Recommendation {
  id: string;
  kind: string;
  alert: boolean;
  impact: 'high' | 'medium' | 'low';
  level: string;
  entityName: string;
  title: string;
  detail: string;
  action: Action | null;
  status: 'open' | 'applied' | 'dismissed' | 'expired';
  appliedAt: string | null;
  outcome: { days: number; before: Totals; after: Totals } | null;
  /** Fewer than about 50 results: an early signal, not a verdict. */
  preliminary?: boolean;
  /** The knowledge it rests on. */
  basis?: KnowledgeRef[];
}

const NETWORKS: Record<string, string> = { meta: 'Meta', google: 'Google', oyklane: 'Oyklane network' };

/** The button for what the recommendation changes, in words. */
function actionLabel(action: Action | null, currency: string | null) {
  if (!action) return null;
  if (action.type === 'set_budget') return `Apply: budget ${money(action.budget, currency)} a day`;
  if (action.type === 'pause') return action.level === 'ad' ? 'Apply: pause the ad' : 'Apply: pause the ad set';
  if (action.type === 'set_bid') return `Apply: target return ${Math.round(Number(action.bidAmount) / 10_000)}%`;
  if (action.type === 'set_split')
    return `Apply: ${Object.entries(action.split)
      .map(([k, v]) => `${NETWORKS[k] ?? k} ${v}%`)
      .join(', ')}`;
  return null;
}

function Outcome({ outcome, currency }: { outcome: NonNullable<Recommendation['outcome']>; currency: string | null }) {
  if (!outcome.days) return null;
  const per = (t: Totals) => (t.conversions ? money((BigInt(t.spend) / BigInt(t.conversions)).toString(), currency) : '—');
  return (
    <p className="mt-1 text-[12px] text-mute">
      {outcome.days} days before → after: spent {money(outcome.before.spend, currency)} → {money(outcome.after.spend, currency)}, clicks{' '}
      {count(outcome.before.clicks)} → {count(outcome.after.clicks)}, results {count(outcome.before.conversions)} →{' '}
      {count(outcome.after.conversions)}, cost per result {per(outcome.before)} → {per(outcome.after)}.
    </p>
  );
}

/** Home: what to change, found from the account's own numbers, with one-click apply. */
export function RecommendationsPanel(props: { currency: string | null }) {
  const { accountId, canEdit } = useAccount();
  const [tab, setTab] = useUrlState<string>('recommendations', 'To do', ['To do', 'Done']);
  const [items, setItems] = useState<Recommendation[] | null>(null);
  const [aiOn, setAiOn] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [explained, setExplained] = useState<Record<string, { text: string; basis: KnowledgeRef[] }>>({});
  const path = { params: { path: { accountId } } };

  const load = useCallback(async () => {
    setError('');
    try {
      const status = tab === 'To do' ? 'open' : 'done';
      const result = await unwrap<{ items: Recommendation[] }>(
        api.GET('/v1/ad-accounts/{accountId}/recommendations', { params: { path: { accountId }, query: { status } } }),
      );
      setItems(result.items);
    } catch (e) {
      setError(errorText(e));
      setItems([]);
    }
  }, [accountId, tab]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    unwrap<{ enabled: boolean }>(api.GET('/v1/ai/status'))
      .then((s) => setAiOn(s.enabled))
      .catch(() => setAiOn(false));
  }, []);

  const run = async (id: string, work: () => Promise<unknown>, done?: string) => {
    setBusy(id);
    setError('');
    setNotice('');
    try {
      await work();
      if (done) setNotice(done);
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  const byId = (id: string) => ({ params: { path: { accountId, id } } });

  return (
    <Section
      title="Recommendations"
      hint="Found from your own results over the last 7 days. Nothing changes until you apply it."
      actions={
        <Button
          size="sm"
          disabled={busy !== null}
          onClick={() =>
            run('check', () => unwrap(api.POST('/v1/ad-accounts/{accountId}/recommendations/check', path)), 'Checked just now.')
          }
        >
          {busy === 'check' ? 'Checking…' : 'Check now'}
        </Button>
      }
    >
      <Tabs items={['To do', 'Done']} active={tab} onChange={setTab} />
      <div className="mt-3">
        {error ? <Banner tone="danger">{error}</Banner> : null}
        {notice ? <Banner tone="ok">{notice}</Banner> : null}
        {items === null ? <p className="text-[13px] text-mute">Loading…</p> : null}
        {items && items.length === 0 ? (
          <p className="text-[13px] text-mute">
            {tab === 'To do' ? 'Nothing to change right now. We look again every few hours.' : 'Nothing applied or dismissed yet.'}
          </p>
        ) : null}
        <ul className="divide-y divide-line">
          {(items ?? []).map((r) => {
            const label = actionLabel(r.action, props.currency);
            return (
              <li key={r.id} className="py-3 first:pt-0">
                <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[13px]">
                      {r.alert ? (
                        <span className="rounded bg-danger/10 px-1.5 py-0.5 text-[11px] font-semibold text-danger">Alert</span>
                      ) : r.impact === 'high' ? (
                        <span className="rounded bg-brand/10 px-1.5 py-0.5 text-[11px] font-semibold text-brand">High impact</span>
                      ) : null}
                      {r.preliminary && r.status === 'open' ? <EarlySignal /> : null}
                      <span className="font-semibold">{r.title}</span>
                      <span className="text-mute">· {r.entityName}</span>
                    </div>
                    <p className="mt-0.5 text-[13px]">{r.detail}</p>
                    {explained[r.id] ? <p className="mt-1 rounded bg-soft px-2.5 py-1.5 text-[13px]">{explained[r.id]!.text}</p> : null}
                    <BasisLine className="mt-1" basis={explained[r.id]?.basis.length ? explained[r.id]!.basis : r.basis} />
                    {r.status !== 'open' ? (
                      <p className="mt-1 text-[12px] text-mute">
                        {r.status === 'applied' ? 'Applied' : 'Dismissed'}
                        {r.status === 'applied' && !r.outcome ? '. The effect is measured after 7 days.' : '.'}
                      </p>
                    ) : null}
                    {r.outcome ? <Outcome outcome={r.outcome} currency={props.currency} /> : null}
                  </div>
                  {r.status === 'open' ? (
                    <div className="flex flex-wrap gap-1.5">
                      {label && canEdit ? (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={busy !== null}
                          onClick={() =>
                            run(r.id, () => unwrap(api.POST('/v1/ad-accounts/{accountId}/recommendations/{id}/apply', byId(r.id))), 'Applied. The change is being sent to the networks.')
                          }
                        >
                          {busy === r.id ? 'Applying…' : label}
                        </Button>
                      ) : null}
                      {r.action?.type === 'open' ? (
                        <Link href={r.action.href} className="rounded-md border border-line px-2.5 py-1 text-[12px] font-semibold hover:bg-soft">
                          Fix it
                        </Link>
                      ) : null}
                      {r.action?.type === 'open' && canEdit ? (
                        <Button
                          size="sm"
                          disabled={busy !== null}
                          onClick={() => run(r.id, () => unwrap(api.POST('/v1/ad-accounts/{accountId}/recommendations/{id}/apply', byId(r.id))))}
                        >
                          Mark as done
                        </Button>
                      ) : null}
                      {aiOn && !explained[r.id] ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy !== null}
                          onClick={async () => {
                            setBusy(`x${r.id}`);
                            try {
                              const result = await unwrap<{ text: string; basis?: KnowledgeRef[] }>(
                                api.POST('/v1/ad-accounts/{accountId}/recommendations/{id}/explain', byId(r.id)),
                              );
                              setExplained((all) => ({ ...all, [r.id]: { text: result.text, basis: result.basis ?? [] } }));
                            } catch (e) {
                              setError(errorText(e));
                            } finally {
                              setBusy(null);
                            }
                          }}
                        >
                          {busy === `x${r.id}` ? 'Explaining…' : 'Explain'}
                        </Button>
                      ) : null}
                      {canEdit ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy !== null}
                          onClick={() => run(r.id, () => unwrap(api.POST('/v1/ad-accounts/{accountId}/recommendations/{id}/dismiss', byId(r.id))))}
                        >
                          Dismiss
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </Section>
  );
}
