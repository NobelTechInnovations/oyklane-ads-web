'use client';

import { useEffect, useState } from 'react';
import { api } from '@/api/client';
import { errorText, unwrap } from '@/api/request';
import type { Objective } from '@/api/types';
import { Button, Field, Select, Tabs, TextArea, TextInput } from '@/ui';
import { BasisLine } from './knowledge-basis';
import type { KnowledgeRef } from './knowledge-basis';

interface Suggestions {
  primaryTexts: string[];
  headlines: string[];
  descriptions: string[];
  basis?: KnowledgeRef[];
}

interface Concept {
  persona: string;
  angle: 'pain' | 'result' | 'alternative' | 'other';
  hookType: 'pain' | 'question' | 'number' | 'call_out';
  hook: string;
  primaryText: string;
  headline: string;
  description: string;
  format: 'image' | 'video' | 'carousel' | 'creator_video';
  offer: string | null;
  why: string;
  basis: KnowledgeRef[];
  issues: { field: string; message: string }[];
}

interface Concepts {
  concepts: Concept[];
  testPlan: { step: string; basis: KnowledgeRef[] }[];
}

const ANGLE: Record<Concept['angle'], string> = {
  pain: 'Pain',
  result: 'Result',
  alternative: 'Better alternative',
  other: 'Other angle',
};
const HOOK: Record<Concept['hookType'], string> = {
  pain: 'pain hook',
  question: 'question hook',
  number: 'number hook',
  call_out: 'call-out hook',
};
const FORMAT: Record<Concept['format'], string> = {
  image: 'Image',
  video: 'Video',
  carousel: 'Carousel',
  creator_video: 'Creator video',
};

const LANGUAGES = [
  ['en', 'English'],
  ['hinglish', 'Hinglish'],
  ['hi', 'Hindi'],
  ['bn', 'Bengali'],
  ['ta', 'Tamil'],
  ['te', 'Telugu'],
  ['mr', 'Marathi'],
  ['gu', 'Gujarati'],
  ['kn', 'Kannada'],
  ['ml', 'Malayalam'],
  ['pa', 'Punjabi'],
  ['es', 'Spanish'],
  ['fr', 'French'],
  ['de', 'German'],
  ['pt', 'Portuguese'],
  ['ar', 'Arabic'],
  ['id', 'Indonesian'],
] as const;
const TONES = ['friendly', 'premium', 'urgent', 'informative'] as const;

function Spark() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z" fill="currentColor" />
    </svg>
  );
}

/** "Write with AI": options for the main text, headlines and descriptions, one click to use. */
export function AiWriter(props: {
  accountId: string;
  objective: Objective;
  networks: string[];
  businessName: string;
  destinationUrl: string;
  initialProduct: string;
  onUseText: (text: string) => void;
  onUseHeadline: (text: string) => void;
  onUseDescription: (text: string) => void;
}) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [product, setProduct] = useState(props.initialProduct);
  const [audience, setAudience] = useState('');
  const [language, setLanguage] = useState('en');
  const [tone, setTone] = useState<(typeof TONES)[number]>('friendly');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Suggestions | null>(null);
  const [mode, setMode] = useState('Write copy');
  const [offer, setOffer] = useState('');
  const [inspiration, setInspiration] = useState('');
  const [howMany, setHowMany] = useState(4);
  const [ideas, setIdeas] = useState<Concepts | null>(null);

  useEffect(() => {
    unwrap<{ enabled: boolean }>(api.GET('/v1/ai/status'))
      .then((status) => setEnabled(status.enabled))
      .catch(() => setEnabled(false));
  }, []);

  if (enabled === null) return null;
  if (!enabled) return <p className="text-[12px] text-mute">AI writing is not switched on for this account yet.</p>;

  const generate = async () => {
    setBusy(true);
    setError('');
    try {
      setResult(
        await unwrap<Suggestions>(
          api.POST('/v1/ad-accounts/{accountId}/ai/ad-copy', {
            params: { path: { accountId: props.accountId } },
            body: {
              product,
              audience,
              language,
              tone,
              objective: props.objective,
              businessName: props.businessName,
              destinationUrl: props.destinationUrl,
              networks: props.networks,
            },
          }),
        ),
      );
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };

  const getIdeas = async () => {
    setBusy(true);
    setError('');
    try {
      setIdeas(
        await unwrap<Concepts>(
          api.POST('/v1/ad-accounts/{accountId}/ai/concepts', {
            params: { path: { accountId: props.accountId } },
            body: {
              product,
              audience,
              offer,
              inspiration,
              language,
              count: howMany,
              objective: props.objective,
              businessName: props.businessName,
              destinationUrl: props.destinationUrl,
              networks: props.networks,
            },
          }),
        ),
      );
    } catch (caught) {
      setError(errorText(caught));
    } finally {
      setBusy(false);
    }
  };

  const applyConcept = (c: Concept) => {
    props.onUseText(c.primaryText);
    props.onUseHeadline(c.headline);
    if (c.description) props.onUseDescription(c.description);
  };

  const group = (title: string, items: string[], use: (text: string) => void, action: string) =>
    items.length ? (
      <div className="mt-3">
        <div className="mb-1 text-[12px] font-semibold text-mute">{title}</div>
        <ul className="space-y-1">
          {items.map((text) => (
            <li key={text} className="flex items-start justify-between gap-2 rounded border border-line bg-white px-2.5 py-1.5 text-[13px]">
              <span className="whitespace-pre-line">{text}</span>
              <Button size="sm" variant="ghost" onClick={() => use(text)}>
                {action}
              </Button>
            </li>
          ))}
        </ul>
      </div>
    ) : null;

  return (
    <div>
      <div className="mb-3">
        <Tabs items={['Write copy', 'New ad ideas']} active={mode} onChange={(m) => { setMode(m); setError(''); }} />
      </div>
      <Field label="What are you promoting?" htmlFor="ai-product">
        <TextArea
          id="ai-product"
          className="min-h-14"
          maxLength={500}
          value={product}
          placeholder="e.g. Handmade 925 silver rings, free shipping, gift box included"
          onChange={(e) => setProduct(e.target.value)}
        />
      </Field>
      <div className="grid gap-2 sm:grid-cols-[1.4fr_1fr_1fr]">
        <Field label="For whom (optional)" htmlFor="ai-audience">
          <TextInput id="ai-audience" maxLength={300} value={audience} placeholder="Young women who like jewellery" onChange={(e) => setAudience(e.target.value)} />
        </Field>
        <Field label="Language" htmlFor="ai-language">
          <Select id="ai-language" value={language} onChange={(e) => setLanguage(e.target.value)}>
            {LANGUAGES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        {mode === 'Write copy' ? (
          <Field label="Tone" htmlFor="ai-tone">
            <Select id="ai-tone" value={tone} onChange={(e) => setTone(e.target.value as (typeof TONES)[number])}>
              {TONES.map((t) => (
                <option key={t} value={t}>
                  {t[0]!.toUpperCase() + t.slice(1)}
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label="How many ideas" htmlFor="ai-count">
            <Select id="ai-count" value={howMany} onChange={(e) => setHowMany(Number(e.target.value))}>
              {[3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
      {mode === 'New ad ideas' ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label="Offer (optional)" htmlFor="ai-offer">
            <TextInput id="ai-offer" maxLength={200} value={offer} placeholder="Trial pack, free delivery, bundle of 3" onChange={(e) => setOffer(e.target.value)} />
          </Field>
          <Field label="An ad you like (optional)" htmlFor="ai-inspiration" hint="We use its idea, never its words.">
            <TextInput id="ai-inspiration" maxLength={1000} value={inspiration} placeholder="Paste its text or describe it" onChange={(e) => setInspiration(e.target.value)} />
          </Field>
        </div>
      ) : null}
      {mode === 'Write copy' ? (
        <Button variant="primary" disabled={busy || product.trim().length < 3} onClick={generate}>
          <Spark />
          {busy ? 'Writing…' : result ? 'Write new options' : 'Write with AI'}
        </Button>
      ) : (
        <Button variant="primary" disabled={busy || product.trim().length < 3} onClick={getIdeas}>
          <Spark />
          {busy ? 'Thinking…' : ideas ? 'Get new ideas' : 'Get ad ideas'}
        </Button>
      )}
      {error ? <p className="mt-2 text-[12px] text-danger">{error}</p> : null}
      {mode === 'New ad ideas' && ideas ? (
        <div className="mt-3 space-y-2">
          {ideas.concepts.map((c) => (
            <div key={c.primaryText} className="rounded border border-line bg-white px-3 py-2 text-[13px]">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold">{c.persona}</div>
                  <div className="text-[12px] text-mute">
                    {ANGLE[c.angle]}, {HOOK[c.hookType]}, {FORMAT[c.format]}
                    {c.offer ? `, offer: ${c.offer}` : ''}
                  </div>
                </div>
                <Button size="sm" onClick={() => applyConcept(c)}>
                  Use this ad
                </Button>
              </div>
              <p className="mt-1.5 whitespace-pre-line">{c.primaryText}</p>
              <p className="mt-1">
                <span className="text-mute">Headline:</span> {c.headline}
                {c.description ? (
                  <>
                    {'  '}
                    <span className="text-mute">Description:</span> {c.description}
                  </>
                ) : null}
              </p>
              {c.why ? <p className="mt-1 text-[12px] text-mute">{c.why}</p> : null}
              {c.issues.length ? (
                <ul className="mt-1 text-[12px] text-danger">
                  {c.issues.map((i) => (
                    <li key={i.field + i.message}>{i.message}</li>
                  ))}
                </ul>
              ) : null}
              <BasisLine className="mt-1" basis={c.basis} />
            </div>
          ))}
          <div className="rounded border border-line bg-soft px-3 py-2 text-[13px]">
            <div className="mb-1 text-[12px] font-semibold text-mute">How to test them</div>
            <ol className="list-decimal space-y-1 pl-5">
              {ideas.testPlan.map((s) => (
                <li key={s.step}>{s.step}</li>
              ))}
            </ol>
          </div>
          <p className="text-[11px] text-mute">AI can make mistakes. Check prices and claims before you publish.</p>
        </div>
      ) : null}
      {mode === 'Write copy' && result ? (
        <div className="mt-1">
          {group('Main text', result.primaryTexts, props.onUseText, 'Use')}
          {group('Headlines', result.headlines, props.onUseHeadline, 'Add')}
          {group('Descriptions', result.descriptions, props.onUseDescription, 'Use')}
          <BasisLine className="mt-2" basis={result.basis} />
          <p className="mt-2 text-[11px] text-mute">AI can make mistakes. Check prices and claims before you publish.</p>
        </div>
      ) : null}
    </div>
  );
}
