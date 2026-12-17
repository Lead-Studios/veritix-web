'use client';

import * as React from 'react';
import useSWR from 'swr';
import {
  WalletForm as BaseWalletForm,
  type WalletFormProps,
} from '@/components/settings/wallet-form';
import {
  DeleteAccount as BaseDeleteAccount,
  type DeleteAccountProps,
} from '@/components/settings/delete-account';
import type { Ticket } from '@/types';

/** True while any of the user's payouts is still escrowed (`/api/payouts`). */
function usePendingPayouts(): boolean {
  const { data } = useSWR<{ items?: Array<{ status: string }> }>('/payouts');
  return Boolean(data?.items?.some((payout) => payout.status === 'Escrowed'));
}

/** WalletForm with the real pending-payouts flag and a confirm before disconnecting. */
export function WalletForm(props: WalletFormProps) {
  const hasPendingPayouts = usePendingPayouts();
  return (
    <BaseWalletForm
      {...props}
      hasPendingPayouts={hasPendingPayouts}
      onDisconnect={async () => {
        const ok = window.confirm(
          'Disconnect this wallet? Payouts stop until you connect another one.',
        );
        if (ok) await props.onDisconnect();
      }}
    />
  );
}

/** DeleteAccount blocked by valid tickets or escrowed payouts. */
export function DeleteAccount(props: DeleteAccountProps) {
  const hasOutstandingPayouts = usePendingPayouts();
  const { data: tickets } = useSWR<Ticket[]>('/tickets');
  const hasOutstandingTickets = Boolean(tickets?.some((ticket) => ticket.status === 'valid'));
  return (
    <BaseDeleteAccount
      {...props}
      hasOutstandingTickets={hasOutstandingTickets}
      hasOutstandingPayouts={hasOutstandingPayouts}
    />
  );
}
