'use client';

import { useEffect, useState } from 'react';
import { api } from '@/api/client';
import { errorText, unwrap } from '@/api/request';
import { Button } from '@/ui';

interface Issue {
  field: string | null;
  network: string | null;
  rule?: string;
  message: string;
}

const FIELD: Record<string, string> = { headline: 'Headline', text: 'Main text', description: 'Description', link: 'Link' };
const NETWORK: Record<string, string> = { meta: 'Meta', google: 'Google', oyklane: 'Oyklane network' };

/**
 * Warns, as the seller writes, about what often gets ads refused. Rule checks run on every change;
 * the AI reviewer only when asked. Warnings never block publishing.
 */
export function PolicyCheck(props: {
  accountId: string;
  networks: string[];
  headlines: string[];
  primaryText: string;
  description: string;
  link: string;
}) {
  const [issues, setIssues] = useState<Issue[]>([]);
  const [ai, setAi] = useState<Issue[] | null>(null);
  const [aiOn, setAiOn] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState('');
  const body = {
    headlines: props.headlines,
    primaryText: props.primaryText,
    description: props.description,
    link: props.link,
    networks: props.networks,
  };
  const key = JSON.stringify(body);

  useEffect(() => {
    unwrap<{ enabled: boolean }>(api.GET('/v1/ai/status'))
      .then((s) => setAiOn(s.enabled))
      .catch(() => setAiOn(false));
  }, []);

  useEffect(() => {
    setAi(null);
    const timer = setTimeout(() => {
      unwrap<{ issues: Issue[] }>(
        api.POST('/v1/ad-accounts/{accountId}/policy-check', {
          params: { path: { accountId: props.accountId } },
          body: { ...JSON.parse(key), ai: false },
        }),
      )
        .then((r) => setIssues(r.issues))
        .catch(() => setIssues([]));
    }, 700);
    return () => clearTimeout(timer);
  }, [key, props.accountId]);

  const askAi = async () => {
    setAsking(true);
    setError('');
    try {
      const r = await unwrap<{ issues: Issue[]; ai: Issue[] | null }>(
        api.POST('/v1/ad-accounts/{accountId}/policy-check', {
          params: { path: { accountId: props.accountId } },
          body: { ...body, ai: true },
        }),
      );
      setIssues(r.issues);
      setAi(r.ai ?? []);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setAsking(false);
    }
  };

  const line = (issue: Issue, index: number) => (
    <li key={index} className="text-warn">
      {issue.field ? <b>{FIELD[issue.field] ?? issue.field}: </b> : null}
      {issue.message}
      {issue.network ? <span className="text-mute"> ({NETWORK[issue.network] ?? issue.network})</span> : null}
    </li>
  );

  return (
    <div className="mt-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[14px] font-semibold">Policy check</h2>
        {aiOn ? (
          <Button size="sm" variant="ghost" disabled={asking} onClick={askAi}>
            {asking ? 'Checking…' : 'Ask AI to check'}
          </Button>
        ) : null}
      </div>
      {issues.length === 0 && (ai === null || ai.length === 0) ? (
        <p className="mt-1 text-[13px] text-ok">
          {ai === null ? 'Nothing that usually gets ads refused.' : 'The AI found nothing likely to be refused.'}
        </p>
      ) : (
        <ul className="ml-4 mt-1 list-disc space-y-1 text-[13px]">
          {issues.map(line)}
          {(ai ?? []).map((issue, i) => line({ ...issue, network: null }, issues.length + i))}
        </ul>
      )}
      {error ? <p className="mt-1 text-[13px] text-danger">{error}</p> : null}
      <p className="mt-1 text-[12px] text-mute">These are warnings to help you avoid refusals. You can still publish.</p>
    </div>
  );
}
