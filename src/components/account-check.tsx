'use client';

import { useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { errorText, unwrap } from '@/api/request';
import { Banner, Button, Section } from '@/ui';
import { BasisLine } from './knowledge-basis';
import type { KnowledgeRef } from './knowledge-basis';

interface AccountCheckResult {
  source: 'ai' | 'rules';
  summary: string;
  priorities: { title: string; why: string; basis: KnowledgeRef[] }[];
  tests: { idea: string; why: string; basis: KnowledgeRef[] }[];
  watch: string[];
  preliminary: boolean;
  knowledgeVersion: string;
}

/** Home ▸ Account check: what to fix first, ideas to test and what to watch, each with its basis. */
export function AccountCheck(props: { onChecked?: () => void }) {
  const { accountId } = useAccount();
  const [result, setResult] = useState<AccountCheckResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const check = async () => {
    setBusy(true);
    setError('');
    try {
      setResult(
        await unwrap<AccountCheckResult>(
          api.POST('/v1/ad-accounts/{accountId}/recommendations/review', { params: { path: { accountId } } }),
        ),
      );
      props.onChecked?.();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section
      title="Account check"
      hint="What to fix first, ideas to test and what to watch, from your last 7 days."
      actions={
        <Button size="sm" variant="primary" disabled={busy} onClick={() => void check()}>
          {busy ? 'Checking…' : result ? 'Check again' : 'Check my account'}
        </Button>
      }
    >
      {error ? <Banner tone="danger">{error}</Banner> : null}
      {!result && !error ? (
        <p className="text-[13px] text-mute">
          Uses the same checks as the recommendations, and the rules behind them: budget steps of 20% every 3 days, no changes while an ad set is learning, tracking and profit first.
        </p>
      ) : null}
      {result ? (
        <div className="text-[13px]">
          {result.preliminary ? (
            <p className="mb-2 text-[12px] text-mute">Fewer than 50 results in the last 7 days, so read these as early signals.</p>
          ) : null}
          <p className="text-[14px]">{result.summary}</p>
          {result.priorities.length ? (
            <>
              <h3 className="mt-3 text-[12px] font-semibold text-mute">Fix first</h3>
              <ol className="mt-1 list-decimal space-y-2 pl-5">
                {result.priorities.map((p) => (
                  <li key={p.title}>
                    <span className="font-semibold">{p.title}</span>
                    <p>{p.why}</p>
                    <BasisLine basis={p.basis} />
                  </li>
                ))}
              </ol>
            </>
          ) : null}
          {result.tests.length ? (
            <>
              <h3 className="mt-3 text-[12px] font-semibold text-mute">Ideas to test</h3>
              <ul className="mt-1 list-disc space-y-2 pl-5">
                {result.tests.map((t) => (
                  <li key={t.idea}>
                    <span className="font-semibold">{t.idea}</span>
                    {t.why ? <p>{t.why}</p> : null}
                    <BasisLine basis={t.basis} />
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {result.watch.length ? (
            <>
              <h3 className="mt-3 text-[12px] font-semibold text-mute">Keep an eye on</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {result.watch.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </>
          ) : null}
          <p className="mt-3 text-[11px] text-mute">
            {result.source === 'ai' ? 'Written by AI from your own numbers.' : 'From the checks alone.'} Nothing changes until you apply it.
          </p>
        </div>
      ) : null}
    </Section>
  );
}
