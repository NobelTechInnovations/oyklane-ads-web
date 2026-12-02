'use client';

import { useEffect, useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { errorText, unwrap } from '@/api/request';
import { Banner, Button, TextArea } from '@/ui';

interface Blocks {
  domains: string[];
  categories: string[];
  available: string[];
}

/**
 * Ads a website owner does not want on their site: a rival's website (and its subdomains) or a
 * whole category. Those ads are never shown there.
 */
export function SiteBlocks(props: { siteId: string; categoryNames: Record<string, string> }) {
  const { accountId, canEdit } = useAccount();
  const [open, setOpen] = useState(false);
  const [available, setAvailable] = useState<string[]>([]);
  const [domains, setDomains] = useState('');
  const [categories, setCategories] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null);
  const path = { params: { path: { accountId, siteId: props.siteId } } };

  useEffect(() => {
    if (!open) return;
    unwrap<Blocks>(api.GET('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}/blocks', path))
      .then((b) => {
        setAvailable(b.available);
        setDomains(b.domains.join('\n'));
        setCategories(b.categories);
      })
      .catch((e) => setMessage({ tone: 'danger', text: errorText(e) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, accountId, props.siteId]);

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const saved = await unwrap<Omit<Blocks, 'available'>>(
        api.PUT('/v1/ad-accounts/{accountId}/publisher/sites/{siteId}/blocks', {
          ...path,
          body: { domains: domains.split(/[\s,]+/).filter(Boolean), categories },
        }),
      );
      setDomains(saved.domains.join('\n'));
      setCategories(saved.categories);
      setMessage({ tone: 'ok', text: 'Saved. These ads no longer show on this website.' });
    } catch (e) {
      setMessage({ tone: 'danger', text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-4">
      <button type="button" className="cursor-pointer text-[13px] font-semibold text-brand" onClick={() => setOpen(!open)}>
        {open ? '▾' : '▸'} Ads you don't want
      </button>
      {open ? (
        <div className="mt-2 space-y-3 rounded-md border border-line p-3">
          {message ? <Banner tone={message.tone}>{message.text}</Banner> : null}
          <div>
            <label htmlFor={`blocks-${props.siteId}`} className="mb-1 block text-[12px] font-semibold">
              Advertiser websites, one per line
            </label>
            <TextArea
              id={`blocks-${props.siteId}`}
              rows={3}
              value={domains}
              disabled={!canEdit}
              placeholder="rival.example"
              onChange={(e) => setDomains(e.target.value)}
            />
            <p className="mt-1 text-[12px] text-mute">Their other addresses on the same website (subdomains) are blocked too.</p>
          </div>
          <fieldset disabled={!canEdit}>
            <legend className="mb-1 text-[12px] font-semibold">Categories</legend>
            <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
              {available.map((key) => (
                <label key={key} className="flex items-center gap-2 text-[13px]">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-brand"
                    checked={categories.includes(key)}
                    onChange={(e) => setCategories(e.target.checked ? [...categories, key] : categories.filter((c) => c !== key))}
                  />
                  {props.categoryNames[key] ?? key}
                </label>
              ))}
            </div>
          </fieldset>
          {canEdit ? (
            <Button size="sm" variant="primary" disabled={busy} onClick={() => void save()}>
              {busy ? 'Saving…' : 'Save'}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
