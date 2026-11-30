'use client';

import { useEffect, useState } from 'react';
import { useAccount } from '@/api/account';
import { api } from '@/api/client';
import { errorText, unwrap } from '@/api/request';
import type { Asset } from '@/api/types';
import { Banner, Button, Section, TextInput } from '@/ui';

export interface StoreProduct {
  id: string;
  title: string;
  description: string;
  price: string | null;
  currency: string | null;
  url: string;
  images: string[];
}

const price = (p: StoreProduct) => {
  if (!p.price) return '';
  const n = Number(p.price);
  if (!Number.isFinite(n)) return p.price;
  try {
    return p.currency ? new Intl.NumberFormat(undefined, { style: 'currency', currency: p.currency }).format(n) : n.toFixed(2);
  } catch {
    return `${n.toFixed(2)} ${p.currency ?? ''}`.trim();
  }
};

/**
 * Create ▸ "From your store": for accounts opened from an Oyklane store. Picking a product fills
 * the ad with its name, description and link, and adds its photos to the media library.
 */
export function StoreProductPicker(props: { onUse: (product: StoreProduct, assets: Asset[], skipped: number) => void }) {
  const { accountId, canEdit } = useAccount();
  const [store, setStore] = useState<{ name: string } | null>(null);
  const [items, setItems] = useState<StoreProduct[]>([]);
  const [q, setQ] = useState('');
  const [searched, setSearched] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      unwrap<{ store: { name: string } | null; items: StoreProduct[] }>(
        api.GET('/v1/ad-accounts/{accountId}/store-products', { params: { path: { accountId }, query: { q } } }),
      )
        .then((r) => {
          if (cancelled) return;
          setStore(r.store);
          setItems(r.items);
          setSearched(q);
          setError('');
        })
        .catch((e) => !cancelled && setError(errorText(e)));
    }, q ? 400 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [accountId, q]);

  if (!store && !error) return null;
  const use = async (p: StoreProduct) => {
    setBusy(p.id);
    setError('');
    try {
      const r = await unwrap<{ product: StoreProduct; assets: Asset[]; skipped: number }>(
        api.POST('/v1/ad-accounts/{accountId}/store-products/{productId}/use', { params: { path: { accountId, productId: p.id } } }),
      );
      props.onUse(r.product, r.assets, r.skipped);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section title="From your store" hint={`Pick a product from ${store?.name ?? 'your Oyklane store'}: its name, description, link and photos fill the ad. You can change them after.`}>
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <TextInput aria-label="Search your products" placeholder="Search your products" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
      {items.length ? (
        <ul className="mt-3 max-h-72 divide-y divide-line overflow-y-auto rounded-md border border-line">
          {items.map((p) => (
            <li key={p.id} className="flex items-center gap-3 px-3 py-2">
              {p.images[0] ? (
                <img src={p.images[0]} alt="" className="h-10 w-10 shrink-0 rounded border border-line object-cover" />
              ) : (
                <span className="h-10 w-10 shrink-0 rounded border border-line bg-soft" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold">{p.title}</span>
                <span className="block text-[12px] text-mute">{price(p) || ' '}</span>
              </span>
              <Button size="sm" disabled={!canEdit || busy !== null} onClick={() => void use(p)}>
                {busy === p.id ? 'Adding…' : 'Use'}
              </Button>
            </li>
          ))}
        </ul>
      ) : store ? (
        <p className="mt-3 text-[13px] text-mute">{searched ? `No products match “${searched}”.` : 'No products found in your store.'}</p>
      ) : null}
    </Section>
  );
}
