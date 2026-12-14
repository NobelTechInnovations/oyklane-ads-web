'use client';

import { useEffect, useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { shortDate } from '@/api/format';
import { unwrap } from '@/api/request';
import { DataTable, Status } from '@/ui';

export type SiteStage = 'add_code' | 'reviewing' | 'not_yet' | 'refused' | 'starting' | 'showing' | 'paused' | 'removing';
export type SpotKind = 'top' | 'in_content' | 'bottom' | 'side_rail' | 'anchor';

export interface AutoAds {
  on: boolean;
  load: 'light' | 'balanced' | 'more';
  spots: Record<SpotKind, boolean>;
  excludedPaths: string[];
}
export interface ReviewCheck {
  key: string;
  ok: boolean;
  /** A failed blocking check keeps ads off; the others only lower the score. */
  blocking: boolean;
  detail: string;
}
export interface SiteReview {
  outcome: 'approved' | 'not_yet' | 'rejected';
  score: number;
  checks: ReviewCheck[];
  reasons: string[];
  pagesRead: number;
  words: number;
  ai: { summary: string } | null;
  /** What the site's own pages say it is about, when that is clear. */
  suggestedCategory?: string | null;
}
export interface SiteJob {
  id: string;
  kind: 'verify' | 'review' | 'ramp' | 'monitor' | 'remove';
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
  attempts: number;
  runAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  requestedBy: 'owner' | 'system' | 'staff';
  result: Record<string, unknown> | null;
  error: string | null;
  createdAt: string;
}

/** The kinds of gap auto ads fill, in the words owners see. */
export const SPOT_NAMES: Record<SpotKind, string> = {
  top: 'Under the header',
  in_content: 'Between paragraphs',
  bottom: 'Above the footer',
  side_rail: 'Side rails',
  anchor: 'Bottom bar on phones',
};

const CHECK_NAMES: Record<string, string> = {
  reachable: 'Home page opens',
  code: 'Code on the home page',
  content: 'Enough content',
  finished: 'A finished site',
  rules: 'Within the rules',
  privacy: 'Privacy policy',
  traffic: 'Real visits',
  ai: 'AI check',
};

const JOB_NAMES: Record<SiteJob['kind'], string> = {
  verify: 'Code check',
  review: 'Review',
  ramp: 'Start step',
  monitor: 'Health check',
  remove: 'Removal',
};
const JOB_STATUS: Record<SiteJob['status'], { tone: 'ok' | 'warn' | 'danger' | 'idle'; text: string }> = {
  queued: { tone: 'idle', text: 'Waiting' },
  running: { tone: 'warn', text: 'Running' },
  done: { tone: 'ok', text: 'Done' },
  failed: { tone: 'danger', text: 'Failed' },
  cancelled: { tone: 'idle', text: 'Stopped' },
};
const ASKED_BY: Record<SiteJob['requestedBy'], string> = {
  owner: 'You',
  system: 'Automatic',
  staff: 'Oyklane',
};

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const share = (value: unknown) => `${Math.round(Number(value ?? 0) * 100)}%`;
const first = (value: unknown) => (Array.isArray(value) && typeof value[0] === 'string' ? value[0] : '');

/** One line on what a job found or did. */
export function jobText(job: SiteJob): string {
  const r = job.result ?? {};
  if (job.status === 'failed') return 'Could not run. Oyklane has been told and will look at it.';
  if (job.error && job.status === 'queued') return 'Could not run this time; it will be tried again.';
  if (job.status === 'queued') return job.result && job.kind === 'verify' && r.found === false ? notFound(r) : `Runs ${shortDate(job.runAt)}`;
  if (job.status === 'running') return 'Running now';
  if (job.status === 'cancelled') return text(r.reason) || 'Stopped: no longer needed.';
  switch (job.kind) {
    case 'verify':
      return r.found ? (r.already ? 'The code was already found.' : `Code found on ${text(r.url)}`) : notFound(r);
    case 'review': {
      const action = text(r.action);
      if (action === 'approved') return `Approved (score ${Number(r.score)} of 100). Ads have started.`;
      if (action === 'refused') return `Refused: ${first(r.reasons)}`;
      if (action === 'not_yet') return `Not yet: ${first(r.reasons)}`;
      return `Reviewed (score ${Number(r.score)} of 100).`;
    }
    case 'ramp': {
      const action = text(r.action);
      if (action === 'raised') return `Ads now on ${share(r.share)} of page views.`;
      if (action === 'held') return `Held at ${share(r.share)}: ${first(r.problems)}`;
      if (action === 'paused') return `Paused: ${first(r.problems)}`;
      return 'Ads on all page views.';
    }
    case 'monitor': {
      const action = text(r.action);
      if (action === 'paused') return `Paused: ${first(r.problems)}`;
      if (action === 'resumed') return `Visits look clean again: ads restart on ${share(r.share)} of page views.`;
      if (action === 'still_paused') return 'Still paused: visits do not look clean yet.';
      if (action === 'skipped') return 'Nothing to check.';
      return `All clear: ${Number(r.pageViews ?? 0).toLocaleString()} page views and ${Number(r.clicks ?? 0).toLocaleString()} clicks in the last 7 days.`;
    }
    case 'remove':
      return Number(r.unitsPaused) > 0 ? `Removed; ${Number(r.unitsPaused)} ad units paused.` : 'Removed.';
  }
}

function notFound(r: Record<string, unknown>) {
  const looked = Array.isArray(r.looked) ? (r.looked as string[]) : [];
  const next = text(r.next);
  return `Not found on ${looked[0] ?? 'the home page'}${next ? `. Looking again ${shortDate(next)}.` : '.'}`;
}

/** The four steps every website goes through, with where this one is. */
export function StageSteps({ stage }: { stage: SiteStage }) {
  const steps = ['Add the code', 'Automatic review', 'Ads start', 'Showing ads'];
  const at: Record<SiteStage, number> = {
    add_code: 0,
    reviewing: 1,
    not_yet: 1,
    refused: 1,
    starting: 2,
    showing: 3,
    paused: 3,
    removing: 3,
  };
  const current = at[stage];
  return (
    <ol className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px]">
      {steps.map((step, i) => (
        <li key={step} className={i === current ? 'font-semibold text-ink' : i < current ? 'text-ok' : 'text-mute'}>
          {i < current ? '✓' : `${i + 1}.`} {step}
        </li>
      ))}
    </ol>
  );
}

/** What the automatic review found, check by check. */
export function ReviewChecks({ review }: { review: SiteReview }) {
  return (
    <div className="space-y-1">
      <DataTable
        columns={['Check', 'Result', '']}
        leftColumns={3}
        minWidth={420}
        rows={review.checks.map((c) => [
          CHECK_NAMES[c.key] ?? c.key,
          <Status key="s" tone={c.ok ? 'ok' : c.blocking ? 'danger' : 'warn'}>
            {c.ok ? 'Passed' : c.blocking ? 'Needs fixing' : 'Advice'}
          </Status>,
          <span key="d" className="whitespace-normal">
            {c.detail}
          </span>,
        ])}
      />
      <p className="text-[12px] text-mute">
        Score {review.score} of 100 · {review.pagesRead} {review.pagesRead === 1 ? 'page' : 'pages'} read ·{' '}
        {review.words.toLocaleString()} words. Sites need 50 or more, with every check above passed.
      </p>
    </div>
  );
}

/** The website's process: every job, newest first. */
export function SiteJobs(props: { siteId: string; version: string }) {
  const { accountId } = useAccount();
  const [jobs, setJobs] = useState<SiteJob[] | null>(null);
  useEffect(() => {
    unwrap<{ items: SiteJob[] }>(
      api.GET('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}/jobs', {
        params: { path: { accountId, siteId: props.siteId } },
      }),
    )
      .then((r) => setJobs(r.items))
      .catch(() => setJobs([]));
  }, [accountId, props.siteId, props.version]);
  if (!jobs) return <p className="text-[13px] text-mute">Loading…</p>;
  if (!jobs.length) return <p className="text-[13px] text-mute">Nothing has run yet.</p>;
  return (
    <DataTable
      columns={['When', 'Job', 'Asked by', 'Status', 'What happened']}
      leftColumns={5}
      minWidth={720}
      rows={jobs.map((job) => [
        shortDate(job.finishedAt ?? job.startedAt ?? job.createdAt),
        JOB_NAMES[job.kind],
        ASKED_BY[job.requestedBy],
        <Status key="s" tone={JOB_STATUS[job.status].tone}>
          {JOB_STATUS[job.status].text}
        </Status>,
        <span key="t" className="whitespace-normal">
          {jobText(job)}
        </span>,
      ])}
    />
  );
}

/** The latest job of a kind, for the status panel. */
export function useLatestJob(siteId: string, kind: SiteJob['kind'], version: string) {
  const { accountId } = useAccount();
  const [job, setJob] = useState<SiteJob | null>(null);
  useEffect(() => {
    unwrap<{ items: SiteJob[] }>(
      api.GET('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}/jobs', {
        params: { path: { accountId, siteId } },
      }),
    )
      .then((r) => setJob(r.items.find((j) => j.kind === kind) ?? null))
      .catch(() => setJob(null));
  }, [accountId, siteId, kind, version]);
  return job;
}
