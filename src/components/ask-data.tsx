'use client';

import { useState } from 'react';
import { useAccount, useCurrency } from '@/api/account';
import { api } from '@/api/client';
import { count, money, percent } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import { Banner, Button, DataTable, Section, TextInput } from '@/ui';

interface Row {
  id: string;
  name: string;
  spend: string;
  impressions: number;
  clicks: number;
  conversions: number;
  conversionValue: string;
  ctr: number | null;
  costPerResult: string | null;
  roas: number | null;
}

const EXAMPLES = ['Which campaign gets sales cheapest?', 'Where did I spend most last week?', 'Which ads have the best click rate?'];

/** Analytics ▸ Ask your data: a question in plain words; the numbers come from your reports. */
export function AskData() {
  const { accountId } = useAccount();
  const currency = useCurrency();
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [answer, setAnswer] = useState<{ answer: string; rows: Row[]; plan: { days: number; level: string } } | null>(null);
  const ask = async (q: string) => {
    if (q.trim().length < 3) return;
    setBusy(true);
    setError('');
    try {
      setAnswer(
        await unwrap(api.POST('/v1/ad-accounts/{accountId}/ask', { params: { path: { accountId } }, body: { question: q } })),
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Ask your data" hint="Ask in plain words. The numbers come from your own reports; AI only puts them into words.">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
      >
        <TextInput
          aria-label="Your question"
          className="min-w-0 flex-1"
          maxLength={300}
          placeholder="Which campaign gets sales cheapest?"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <Button type="submit" variant="primary" disabled={busy || question.trim().length < 3}>
          {busy ? 'Looking…' : 'Ask'}
        </Button>
      </form>
      <div className="mt-2 flex flex-wrap gap-2 text-[12px]">
        {EXAMPLES.map((e) => (
          <button
            key={e}
            type="button"
            className="cursor-pointer rounded-full border border-line px-2.5 py-0.5 text-mute hover:bg-soft"
            onClick={() => {
              setQuestion(e);
              void ask(e);
            }}
          >
            {e}
          </button>
        ))}
      </div>
      {error ? (
        <div className="mt-3">
          <Banner tone="danger">{error}</Banner>
        </div>
      ) : null}
      {answer ? (
        <div className="mt-3">
          <p className="rounded-md bg-soft px-3 py-2 text-[13px]">{answer.answer}</p>
          {answer.rows.length ? (
            <div className="mt-2">
              <DataTable
                columns={['Name', 'Spent', 'Results', 'Cost per result', 'ROAS', 'Clicks', 'CTR']}
                leftColumns={1}
                minWidth={640}
                rows={answer.rows.map((r) => [
                  r.name,
                  money(r.spend, currency),
                  count(r.conversions),
                  r.costPerResult ? money(r.costPerResult, currency) : '—',
                  r.roas === null ? '—' : `${r.roas.toFixed(2)}×`,
                  count(r.clicks),
                  percent(r.ctr),
                ])}
              />
              <p className="mt-1 text-[12px] text-mute">
                Last {answer.plan.days} days, by {answer.plan.level.replace('_', ' ')}.
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
    </Section>
  );
}
