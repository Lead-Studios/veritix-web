'use client';

import * as React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { apiRequest } from '@/lib/api-client';
import { env } from '@/lib/env';
import { freighterWallet } from '@/lib/freighter';
import { formatXLM } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { OrderStatus } from '@/types';

/**
 * Wallet payment step.
 *
 * The flow is prepare → sign → submit → confirm:
 *
 *   1. `POST /api/orders` opens the escrow and returns an unsigned envelope.
 *      Escrow creation needs the platform secret key, so it happens behind the
 *      API route, never here.
 *   2. The envelope goes to Freighter to sign. The extension injects itself on
 *      the page, so signing needs no SDK import — we only ever pass it an XDR
 *      string and get one back.
 *   3. `PATCH /api/orders` submits the signed envelope.
 *   4. Checkout polls `GET /api/orders?id=` until the backend reports the
 *      transaction confirmed, or a bounded number of attempts runs out. The
 *      order is not treated as paid before confirmation, and a pending timeout
 *      or a run of network errors offers a retry instead of hanging forever.
 */

/** The parts of the Freighter extension API this step uses. */
interface FreighterProvider {
  getPublicKey(): Promise<string>;
  getNetwork?(): Promise<string>;
  signTransaction(
    xdr: string,
    options?: { network?: string; address?: string },
  ): Promise<string | { signedTxXdr?: string; error?: string }>;
}

interface OrderRecord {
  id: string;
  status: OrderStatus;
  escrowId: string;
  paymentXdr?: string;
}

export type PaymentStatus =
  | 'idle'
  | 'connecting'
  | 'preparing'
  | 'signing'
  | 'pending'
  | 'pending-timeout'
  | 'network-error'
  | 'paid'
  | 'no-wallet'
  | 'rejected'
  | 'insufficient'
  | 'network-mismatch'
  | 'failed';

export interface PaymentStepProps {
  eventId: string;
  lines: Array<{ tierId: string; quantity: number }>;
  /** Name and email the tickets are issued to; payment waits until both are valid. */
  buyer?: { name: string; email: string };
  /** Order total in stroops. Rendered through `formatXLM`. */
  amountStroops: bigint;
  /** Fires once the backend confirms the transaction; the order is paid then. */
  onPaid?: (order: { id: string; escrowId: string }) => void;
  pollIntervalMs?: number;
  /** Give up waiting for settlement after this many polls; then retry is offered. */
  maxPollAttempts?: number;
}

/** Consecutive failed polls that surface a network error instead of retrying forever. */
const MAX_POLL_ERRORS = 3;

/** Freighter injects itself on the page under one of these names. */
function freighter(): FreighterProvider | null {
  return freighterWallet();
}

/** The wallet must be on the network this app targets, or the envelope is void. */
function networkMatches(network: string): boolean {
  const value = network.trim().toLowerCase();

  return env.NEXT_PUBLIC_STELLAR_NETWORK === 'testnet'
    ? value === 'testnet'
    : value === 'public' || value === 'mainnet';
}

interface FailureCopy {
  title: string;
  description: string;
  tone: 'destructive' | 'warning';
}

const FAILURE_COPY: Record<
  'no-wallet' | 'rejected' | 'insufficient' | 'network-mismatch' | 'failed',
  FailureCopy
> = {
  'no-wallet': {
    title: 'No Stellar wallet found',
    description:
      'Install the Freighter extension and reload, then connect it to pay with XLM.',
    tone: 'warning',
  },
  rejected: {
    title: 'Payment rejected',
    description:
      'You declined the request in your wallet, so nothing was charged. Your tickets are still selected.',
    tone: 'destructive',
  },
  insufficient: {
    title: 'Not enough XLM',
    description:
      'The wallet balance does not cover this order plus the network fee. Top up and try again — nothing was charged.',
    tone: 'destructive',
  },
  'network-mismatch': {
    title: 'Wrong network',
    description: `Your wallet is not on ${env.NEXT_PUBLIC_STELLAR_NETWORK}. Switch networks in the extension and reconnect before paying.`,
    tone: 'warning',
  },
  failed: {
    title: 'Payment did not go through',
    description:
      'Something went wrong before the transaction was submitted. Nothing was charged and you can safely try again.',
    tone: 'destructive',
  },
};

/** Map a thrown value onto the failure we can actually explain. */
function classify(error: unknown, phase: 'connect' | 'sign'): PaymentStatus {
  // EIP-1193 style rejection code, which Freighter follows.
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? (error as { code?: unknown }).code
      : undefined;
  if (code === 4001) return 'rejected';

  const text = `${
    error instanceof Error ? `${error.name} ${error.message}` : String(error)
  }`.toLowerCase();

  if (text.includes('reject') || text.includes('denied') || text.includes('declin')) {
    return 'rejected';
  }
  if (
    text.includes('insufficient') ||
    text.includes('underfunded') ||
    text.includes('balance')
  ) {
    return 'insufficient';
  }
  if (
    text.includes('passphrase') ||
    text.includes('wrong network') ||
    text.includes('network mismatch')
  ) {
    return 'network-mismatch';
  }
  if (
    text.includes('failed to fetch') ||
    text.includes('network error') ||
    text.includes('networkerror') ||
    text.includes('timeout')
  ) {
    return 'network-error';
  }

  return phase === 'connect' ? 'no-wallet' : 'failed';
}

export function PaymentStep({
  eventId,
  lines,
  amountStroops,
  buyer,
  onPaid,
  pollIntervalMs = 4_000,
  maxPollAttempts = 30,
}: PaymentStepProps) {
  const [address, setAddress] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<PaymentStatus>('idle');
  const [order, setOrder] = React.useState<OrderRecord | null>(null);

  const mountedRef = React.useRef(true);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptsRef = React.useRef(0);
  const pollErrorsRef = React.useRef(0);
  /** Order created but not yet submitted (e.g. the signature was rejected). */
  const pendingOrderRef = React.useRef<OrderRecord | null>(null);

  React.useEffect(
    () => () => {
      mountedRef.current = false;
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  /**
   * Keep asking until the order settles, up to a bounded number of attempts.
   *
   * A dropped poll is not a failed payment, so a single error is retried; but
   * repeated failures move to `network-error` rather than looping silently and
   * forever. Reaching the attempt cap while the order is still pending moves to
   * `pending-timeout`, which offers a retry instead of pretending it settled.
   */
  // The poll reschedules itself; going through a ref avoids referencing the callback inside its
  // own declaration.
  const pollRef = React.useRef<(orderId: string) => Promise<void>>(async () => {});

  const pollForSettlement = React.useCallback(
    async (orderId: string) => {
      attemptsRef.current += 1;

      try {
        const latest = await apiRequest<OrderRecord>(
          `/orders?id=${encodeURIComponent(orderId)}`,
        );
        if (!mountedRef.current) return;

        pollErrorsRef.current = 0;
        setOrder(latest);

        if (latest.status === 'paid') {
          setStatus('paid');
          onPaid?.({ id: latest.id, escrowId: latest.escrowId });
          return;
        }
        if (latest.status === 'failed') {
          setStatus('failed');
          return;
        }
      } catch {
        if (!mountedRef.current) return;
        // A single dropped poll is not a failed payment — keep waiting. Only a
        // run of failures means the backend is unreachable.
        pollErrorsRef.current += 1;
        if (pollErrorsRef.current >= MAX_POLL_ERRORS) {
          setStatus('network-error');
          return;
        }
      }

      if (!mountedRef.current) return;
      if (attemptsRef.current >= maxPollAttempts) {
        setStatus('pending-timeout');
        return;
      }
      timerRef.current = setTimeout(
        () => void pollRef.current(orderId),
        pollIntervalMs,
      );
    },
    [onPaid, pollIntervalMs, maxPollAttempts],
  );

  React.useEffect(() => {
    pollRef.current = pollForSettlement;
  }, [pollForSettlement]);

  /** Restart settlement polling from the top, clearing both counters. */
  const retryPolling = React.useCallback(() => {
    if (!order) return;
    attemptsRef.current = 0;
    pollErrorsRef.current = 0;
    setStatus('pending');
    void pollForSettlement(order.id);
  }, [order, pollForSettlement]);

  const connect = React.useCallback(async () => {
    const provider = freighter();

    if (!provider) {
      setStatus('no-wallet');
      return;
    }

    setStatus('connecting');

    try {
      const publicKey = await provider.getPublicKey();
      if (!publicKey) throw new Error('The wallet did not return an address');

      const walletNetwork = (await provider.getNetwork?.()) ?? '';
      if (walletNetwork && !networkMatches(walletNetwork)) {
        setStatus('network-mismatch');
        return;
      }

      setAddress(publicKey);
      setStatus('idle');
    } catch (error) {
      setStatus(classify(error, 'connect'));
    }
  }, []);

  const pay = React.useCallback(async () => {
    const provider = freighter();

    if (!provider || !address) {
      setStatus('no-wallet');
      return;
    }

    try {
      // 1. Create the order and its escrow; the backend prepares the envelope.
      setStatus('preparing');
      const created = pendingOrderRef.current ?? await apiRequest<OrderRecord>('/orders', {
        method: 'POST',
        body: {
          eventId,
          buyerAddress: address,
          amountStroops: amountStroops.toString(),
          lines,
          buyer,
        },
      });

      if (!mountedRef.current) return;
      pendingOrderRef.current = created;
      setOrder(created);

      if (!created.paymentXdr) {
        throw new Error('Escrow was created without a payment envelope to sign');
      }

      // 2. Sign it in the wallet.
      setStatus('signing');
      const signed = await provider.signTransaction(created.paymentXdr, {
        network: env.NEXT_PUBLIC_STELLAR_NETWORK,
        address,
      });
      const signedXdr = typeof signed === 'string' ? signed : (signed.signedTxXdr ?? '');
      if (!signedXdr) {
        throw new Error(
          typeof signed === 'object' && signed.error
            ? signed.error
            : 'The wallet did not return a signed transaction',
        );
      }

      // 3. Submit, then wait for the network to confirm.
      setStatus('pending');
      const submitted = await apiRequest<OrderRecord>('/orders', {
        method: 'PATCH',
        body: { orderId: created.id, signedXdr },
      });

      if (!mountedRef.current) return;
      pendingOrderRef.current = null;
      setOrder(submitted);
      attemptsRef.current = 0;
      pollErrorsRef.current = 0;
      void pollForSettlement(submitted.id);
    } catch (error) {
      if (!mountedRef.current) return;
      setStatus(classify(error, 'sign'));
    }
  }, [address, amountStroops, buyer, eventId, lines, pollForSettlement]);

  const buyerValid =
    !buyer ||
    (buyer.name.trim().length > 0 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyer.email.trim()));

  const isBusy =
    status === 'connecting' ||
    status === 'preparing' ||
    status === 'signing' ||
    status === 'pending';
  const isPaid = status === 'paid';
  const isPendingTimeout = status === 'pending-timeout';
  const isNetworkError = status === 'network-error';
  const isAwaitingRetry = isPendingTimeout || isNetworkError;
  const isFailure =
    status === 'no-wallet' ||
    status === 'rejected' ||
    status === 'insufficient' ||
    status === 'network-mismatch' ||
    status === 'failed';
  const failure = isFailure ? FAILURE_COPY[status] : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Payment</CardTitle>
        <CardDescription>
          Your payment is held in escrow on Stellar until the event completes.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4 rounded-md border border-border bg-secondary/40 p-4">
          <div className="space-y-1">
            <p className="text-sm text-muted-foreground">Amount due</p>
            <p className="text-lg font-semibold tabular-nums">
              {formatXLM(amountStroops)} XLM
            </p>
          </div>

          {address ? (
            <div className="text-right">
              <p className="text-sm text-muted-foreground">Wallet</p>
              <p className="break-all font-mono text-xs">{address}</p>
            </div>
          ) : (
            <Button type="button" variant="outline" onClick={() => void connect()}>
              <Wallet aria-hidden="true" />
              {status === 'connecting' ? 'Connecting…' : 'Connect wallet'}
            </Button>
          )}
        </div>

        {failure && (
          <div
            role="alert"
            className={cn(
              'flex gap-3 rounded-md border p-4 text-sm',
              failure.tone === 'destructive'
                ? 'border-destructive/30 bg-destructive/5'
                : 'border-warning/40 bg-warning/10',
            )}
          >
            <AlertTriangle
              className={cn(
                'mt-0.5 size-4 shrink-0',
                failure.tone === 'destructive' ? 'text-destructive' : 'text-warning',
              )}
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-medium text-foreground">{failure.title}</p>
              <p className="text-muted-foreground">{failure.description}</p>
            </div>
          </div>
        )}

        {status === 'pending' && order && (
          <div
            role="status"
            className="flex gap-3 rounded-md border border-border bg-secondary/40 p-4 text-sm"
          >
            <LoaderCircle
              className="mt-0.5 size-4 shrink-0 animate-spin"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-medium text-foreground">Waiting for confirmation</p>
              <p className="text-muted-foreground">
                The signed payment has been submitted. We will not mark this order paid
                until the network confirms it.
              </p>
              <p className="break-all font-mono text-xs text-muted-foreground">
                Escrow {order.escrowId}
              </p>
            </div>
          </div>
        )}

        {isPaid && order && (
          <div
            role="status"
            className="flex gap-3 rounded-md border border-success/40 bg-success/10 p-4 text-sm"
          >
            <CheckCircle2
              className="mt-0.5 size-4 shrink-0 text-success"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-medium text-foreground">Payment confirmed</p>
              <p className="text-muted-foreground">
                Your tickets are on their way. Keep the escrow reference for your records.
              </p>
              <p className="break-all font-mono text-xs text-muted-foreground">
                Escrow {order.escrowId}
              </p>
            </div>
          </div>
        )}

        {isPendingTimeout && order && (
          <div
            role="status"
            className="flex gap-3 rounded-md border border-warning/40 bg-warning/10 p-4 text-sm"
          >
            <Clock className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-medium text-foreground">
                Still pending — check again later
              </p>
              <p className="text-muted-foreground">
                The network has not confirmed this payment yet. Your funds are still in
                escrow and nothing has been charged twice; retry to check again.
              </p>
              <p className="break-all font-mono text-xs text-muted-foreground">
                Escrow {order.escrowId}
              </p>
            </div>
          </div>
        )}

        {isNetworkError && (
          <div
            role="alert"
            className="flex gap-3 rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm"
          >
            <AlertTriangle
              className="mt-0.5 size-4 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <p className="font-medium text-foreground">Connection problem</p>
              <p className="text-muted-foreground">
                We could not reach the server to confirm the payment. It may still be
                processing — retry to check again.
              </p>
            </div>
          </div>
        )}

        {isAwaitingRetry && order && (
          <div className="flex justify-end">
            <Button type="button" variant="outline" onClick={retryPolling}>
              <RefreshCw aria-hidden="true" />
              Retry
            </Button>
          </div>
        )}

        {!address && status === 'idle' && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
            Connect a wallet to continue — nothing is charged until you sign.
          </p>
        )}

        {status === 'pending' && !order && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Clock className="size-4 shrink-0" aria-hidden="true" />
            Waiting for the submitted transaction.
          </p>
        )}
      </CardContent>

      <CardFooter className="justify-end">
        <Button
          type="button"
          disabled={!address || !buyerValid || isBusy || isPaid || isAwaitingRetry}
          onClick={() => void pay()}
        >
          {isBusy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
          {isPaid
            ? 'Paid'
            : isBusy
              ? 'Processing…'
              : `Pay ${formatXLM(amountStroops)} XLM`}
        </Button>
      </CardFooter>
    </Card>
  );
}
