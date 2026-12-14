'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { useConnections } from '@/api/connections';
import type { Connection } from '@/api/types';
import { Banner, Select } from '@/ui';

/** The networks a seller can connect, as the page address names them. */
export const NETWORK_KEYS = ['meta', 'google', 'amazon'];

/** Pages that read the seller's own network account: choose the network, or say how to connect one. */
export function NetworkGate(props: {
  networkKey: string;
  onChange: (key: string) => void;
  children: (connection: Connection) => ReactNode;
}) {
  const { items } = useConnections();
  if (items === null) return <p className="text-[13px] text-mute">Loading…</p>;
  const ready = items.filter((c) => c.via !== 'built_in' && c.ready);
  const current = ready.find((c) => c.networkKey === props.networkKey) ?? ready[0];
  if (!current) {
    return (
      <Banner tone="info">
        Connect Meta first, then everything in your ad account shows here.{' '}
        <Link href="/settings" className="font-semibold text-brand">
          Go to Settings
        </Link>
      </Banner>
    );
  }
  return (
    <>
      {ready.length > 1 ? (
        <Select aria-label="Network" className="mb-2 max-w-60" value={current.networkKey} onChange={(e) => props.onChange(e.target.value)}>
          {ready.map((c) => (
            <option key={c.networkKey} value={c.networkKey}>
              {c.name}
            </option>
          ))}
        </Select>
      ) : null}
      {props.children(current)}
    </>
  );
}
