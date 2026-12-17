'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MIN_TIER_QUANTITY } from '@/lib/event-schema';
import type { TicketTier } from '@/types';

type DraftTier = Pick<TicketTier, 'name' | 'priceMinor' | 'quantityTotal'>;

/**
 * Internal representation that carries a stable client-side key alongside each
 * tier. Keying rows by a stable id means removing row 0 of 3 does not shift
 * focus to what was row 1.
 */
type KeyedTier = DraftTier & {
  key: string;
  /**
   * What the organizer typed in the price box, e.g. "25.5". Kept as text so a
   * half-typed "25." is not rewritten under their cursor; `priceMinor` is
   * derived from it.
   */
  priceInput: string;
};

const PRICE_ERROR = 'Enter a price like 25 or 25.50.';

/** 5050 -> "50.50". Minor units are cents: two decimal places. */
export function formatPrice(priceMinor: number): string {
  if (!Number.isFinite(priceMinor) || priceMinor < 0) return '';
  const whole = Math.trunc(priceMinor / 100);
  const cents = String(Math.round(priceMinor % 100)).padStart(2, '0');
  return `${whole}.${cents}`;
}

/**
 * "25.50" -> 2550. Returns null for anything that is not a non-negative
 * amount with at most two decimal places. Done on the digits rather than with
 * `Number(text) * 100`, so 19.99 becomes 1999 and not 1998.9999999999998.
 */
export function parsePrice(text: string): number | null {
  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(text.trim());
  if (!match) return null;
  const [, whole, fraction = ''] = match;
  if (whole === '' && fraction === '') return null;
  const minor = Number(whole || '0') * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(minor) ? minor : null;
}

function quantityError(quantity: number): string | null {
  if (!Number.isInteger(quantity)) return 'Quantity must be a whole number.';
  if (quantity < MIN_TIER_QUANTITY)
    return `Quantity must be at least ${MIN_TIER_QUANTITY}.`;
  return null;
}

const createKey = () => `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const toKeyed = (tiers: DraftTier[]): KeyedTier[] =>
  tiers.map((t) => ({ ...t, key: nextKey(), priceInput: formatPrice(t.priceMinor) }));

const strip = (tiers: KeyedTier[]): DraftTier[] =>
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  tiers.map(({ key: _k, priceInput: _p, ...t }) => t);

export function TierEditor({
  tiers,
  onChange,
}: {
  tiers: DraftTier[];
  onChange: (tiers: DraftTier[]) => void;
}) {
  const baseId = React.useId();
  const [rows, setRows] = React.useState<KeyedTier[]>(() => toKeyed(tiers));
  const previousTiersRef = React.useRef<DraftTier[]>(tiers);

  React.useEffect(() => {
    if (sameTiers(previousTiersRef.current, tiers)) return;
    previousTiersRef.current = tiers;
    setRows(toKeyed(tiers));
  }, [tiers]);

  const commit = (next: KeyedTier[]) => {
    setRows(next);
    const stripped = strip(next);
    previousTiersRef.current = stripped;
    onChange(stripped);
  };

  const addTier = () =>
    commit([
      ...rows,
      { key: nextKey(), name: '', priceMinor: 0, priceInput: '0.00', quantityTotal: 0 },
    ]);

  const removeTier = (key: string) => commit(rows.filter((row) => row.key !== key));

  const updateTier = (key: string, patch: Partial<KeyedTier>) =>
    commit(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const updatePrice = (key: string, text: string) => {
    // An unparseable price is reported as NaN rather than the last good value,
    // so the form cannot be submitted with a price the organizer did not type.
    updateTier(key, { priceInput: text, priceMinor: parsePrice(text) ?? Number.NaN });
  };

  return (
    <div className="space-y-3">
      {rows.map((tier, index) => {
        const nameId = `${baseId}-${tier.key}-name`;
        const priceId = `${baseId}-${tier.key}-price`;
        const qtyId = `${baseId}-${tier.key}-qty`;
        const priceErrorId = `${priceId}-error`;
        const qtyErrorId = `${qtyId}-error`;
        const humanIndex = index + 1;
        const priceInvalid = parsePrice(tier.priceInput) === null;
        const qtyMessage = quantityError(tier.quantityTotal);

        return (
          <div key={tier.key} className="rounded-md border border-input p-3 space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor={nameId}>Tier {humanIndex} name</Label>
              <Input
                id={nameId}
                value={tier.name}
                placeholder="e.g. General Admission"
                onChange={(e) => updateTier(tier.key, { name: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor={priceId}>Price</Label>
                <Input
                  id={priceId}
                  type="text"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={tier.priceInput}
                  onChange={(e) => updatePrice(tier.key, e.target.value)}
                  aria-invalid={priceInvalid || undefined}
                  aria-describedby={priceInvalid ? priceErrorId : undefined}
                />
                {priceInvalid && (
                  <p id={priceErrorId} role="alert" className="text-sm text-destructive">
                    {PRICE_ERROR}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={qtyId}>Quantity</Label>
                <Input
                  id={qtyId}
                  type="number"
                  inputMode="numeric"
                  min={MIN_TIER_QUANTITY}
                  value={tier.quantityTotal}
                  onChange={(e) =>
                    updateTier(tier.key, { quantityTotal: Number(e.target.value) })
                  }
                  aria-invalid={qtyMessage ? true : undefined}
                  aria-describedby={qtyMessage ? qtyErrorId : undefined}
                />
                {qtyMessage && (
                  <p id={qtyErrorId} role="alert" className="text-sm text-destructive">
                    {qtyMessage}
                  </p>
                )}
              </div>
            </div>

            <div className="flex justify-end">
              <Button variant="ghost" size="sm" onClick={() => removeTier(tier.key)}>
                Remove tier {humanIndex}
              </Button>
            </div>
          </div>
        );
      })}

      <Button variant="outline" onClick={addTier}>
        Add tier
      </Button>

      {rows.length === 0 && (
        <p role="alert" className="text-sm text-destructive">
          At least one tier is required.
        </p>
      )}
    </div>
  );
}
