'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/api/client';
import { microsToInput, money, shortDate, toMicros } from '@/api/format';
import { errorText, unwrap } from '@/api/request';
import { Banner, Button, Field, Modal, Section, Status, TextInput } from '@/ui';

export interface OnlinePaymentItem {
  id: string;
  receipt: string;
  purpose: 'top_up' | 'invoice';
  invoiceId: string | null;
  mode: 'test' | 'live';
  status: 'pending' | 'paid' | 'failed' | 'review';
  amount: string;
  currency: string;
  providerRef: string | null;
  method: string | null;
  message: string | null;
  createdAt: string;
  paidAt: string | null;
}

export interface PaymentOptions {
  available: boolean;
  reason: string | null;
  testMode: boolean;
  currency: string | null;
  minimum: string;
  maximum: string;
  items: OnlinePaymentItem[];
}

/** Whether the account can pay online now (PayU), and its online payments. */
export function usePaymentOptions(accountId: string) {
  const [options, setOptions] = useState<PaymentOptions | null>(null);
  const load = useCallback(() => {
    unwrap<PaymentOptions>(api.GET('/v1/ad-accounts/{accountId}/payments', { params: { path: { accountId } } }))
      .then(setOptions)
      .catch(() => setOptions(null));
  }, [accountId]);
  useEffect(load, [load]);
  return options;
}

/** The browser leaves for PayU's page by posting its form. */
function postToProvider(action: string, fields: Record<string, string>) {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = action;
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}

/** "Add money" (a wallet top-up) or "Pay invoice": details here, then PayU's page. */
export function PayDialog(props: {
  accountId: string;
  options: PaymentOptions;
  invoice?: { id: string; month: string; amount: string; currency: string };
  onClose: () => void;
}) {
  const { options, invoice } = props;
  const currency = invoice?.currency ?? options.currency ?? '';
  const [amount, setAmount] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const micros = invoice ? invoice.amount : toMicros(amount);

  const go = async () => {
    setError('');
    if (!micros) return setError('Enter the amount, for example 5000.');
    setBusy(true);
    try {
      const body = invoice
        ? { purpose: 'invoice' as const, invoiceId: invoice.id, phone }
        : { purpose: 'top_up' as const, amount: micros, phone };
      const started = await unwrap<{ action: string; fields: Record<string, string> }>(
        api.POST('/v1/ad-accounts/{accountId}/payments', { params: { path: { accountId: props.accountId } }, body }),
      );
      postToProvider(started.action, started.fields);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  const month = invoice
    ? new Date(`${invoice.month}-01T00:00:00Z`).toLocaleDateString(undefined, { month: 'long', year: 'numeric', timeZone: 'UTC' })
    : '';
  return (
    <Modal
      title={invoice ? `Pay invoice · ${month}` : 'Add money to your wallet'}
      onClose={props.onClose}
      footer={
        <>
          <Button onClick={props.onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => void go()} disabled={busy || !phone.trim() || (!invoice && !amount.trim())}>
            {busy ? 'Opening PayU…' : 'Continue to PayU'}
          </Button>
        </>
      }
    >
      <div className="max-w-[420px] space-y-3">
        {options.testMode ? (
          <Banner tone="info">Test mode: use PayU’s test cards or test UPI. No real money is taken.</Banner>
        ) : null}
        {invoice ? (
          <p className="text-[13px]">
            Amount due: <strong className="tabular-nums">{money(invoice.amount, invoice.currency)}</strong>
          </p>
        ) : (
          <Field
            label={`Amount (${currency})`}
            htmlFor="pay-amount"
            hint={`From ${money(options.minimum, currency)} to ${money(options.maximum, currency)}.`}
          >
            <TextInput
              id="pay-amount"
              inputMode="decimal"
              autoComplete="off"
              placeholder={microsToInput(options.minimum)}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
        )}
        <Field label="Mobile number" htmlFor="pay-phone" hint="PayU sends the payment receipt to this number.">
          <TextInput id="pay-phone" type="tel" autoComplete="tel" maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} />
        </Field>
        <p className="text-[12px] text-mute">
          You go to PayU’s secure page to pay by card, UPI or net banking, then come back here. Oyklane never sees your card details.
        </p>
        {error ? <p className="text-[13px] text-danger">{error}</p> : null}
      </div>
    </Modal>
  );
}

const STATUS: Record<OnlinePaymentItem['status'], { tone: 'ok' | 'warn' | 'danger' | 'idle'; text: string }> = {
  paid: { tone: 'ok', text: 'Paid' },
  pending: { tone: 'idle', text: 'Waiting for PayU' },
  failed: { tone: 'danger', text: 'Didn’t go through' },
  review: { tone: 'warn', text: 'Being checked' },
};

/** Settings ▸ Online payments: what was paid through PayU, and what is still being confirmed. */
export function OnlinePayments(props: { options: PaymentOptions | null }) {
  const items = props.options?.items ?? [];
  if (!items.length) return null;
  return (
    <Section id="payments" title="Online payments" hint="Payments made by card, UPI or net banking through PayU.">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="border-b border-line text-left text-mute">
            <th className="py-1.5 font-medium">Date</th>
            <th className="py-1.5 font-medium">For</th>
            <th className="py-1.5 font-medium">Amount</th>
            <th className="py-1.5 font-medium">Status</th>
            <th className="py-1.5 font-medium">Receipt</th>
          </tr>
        </thead>
        <tbody>
          {items.map((p) => (
            <tr key={p.id} className="border-b border-line last:border-0">
              <td className="py-1.5">{shortDate(p.createdAt)}</td>
              <td className="py-1.5">
                {p.purpose === 'invoice' ? 'Invoice' : 'Wallet'}
                {p.mode === 'test' ? <span className="ml-1 text-mute">(test)</span> : null}
              </td>
              <td className="py-1.5 tabular-nums">{money(p.amount, p.currency)}</td>
              <td className="py-1.5">
                <Status tone={STATUS[p.status].tone}>{STATUS[p.status].text}</Status>
                {p.status === 'failed' && p.message ? <div className="text-[12px] text-mute">{p.message}</div> : null}
              </td>
              <td className="py-1.5 text-mute tabular-nums">{p.receipt}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

/** The banner after PayU sends the payer back (?payment=…). */
export const PAYMENT_RETURNS: Record<string, { tone: 'ok' | 'info' | 'danger'; text: string }> = {
  paid: { tone: 'ok', text: 'Payment received. Thank you. It shows below.' },
  pending: { tone: 'info', text: 'We’re confirming your payment with PayU. It shows here within a few minutes.' },
  review: { tone: 'info', text: 'We received your payment and our team is checking it. It shows here within a working day.' },
  failed: { tone: 'danger', text: 'The payment didn’t go through. You can try again, or use another card or method.' },
  unverified: { tone: 'info', text: 'We couldn’t confirm this payment yet. If money was taken, it shows here within a few minutes.' },
  unknown: { tone: 'info', text: 'We couldn’t find this payment. If money was taken, contact Oyklane support with the PayU receipt.' },
};
