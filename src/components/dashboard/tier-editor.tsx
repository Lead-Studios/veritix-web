'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { TicketTier } from '@/types';

type DraftTier = Pick<TicketTier, 'name' | 'priceMinor' | 'quantityTotal'>;
type KeyedTier = DraftTier & { key: string };

const createKey = () => `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const toKeyed = (tiers: DraftTier[]): KeyedTier[] =>
  tiers.map((tier) => ({ ...tier, key: createKey() }));

const strip = (tiers: KeyedTier[]): DraftTier[] =>
  tiers.map(({ key: _key, ...tier }) => tier);

function sameTiers(left: DraftTier[], right: DraftTier[]): boolean {
  if (left.length !== right.length) return false;
  return left.every((tier, index) => {
    const other = right[index];
    return (
      tier.name === other?.name &&
      tier.priceMinor === other?.priceMinor &&
      tier.quantityTotal === other?.quantityTotal
    );
  });
}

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
    commit([...rows, { key: createKey(), name: '', priceMinor: 0, quantityTotal: 0 }]);

  const removeTier = (key: string) => commit(rows.filter((row) => row.key !== key));

  const updateTier = (key: string, patch: Partial<DraftTier>) =>
    commit(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  const invalid = rows.some((tier) => tier.priceMinor < 0 || tier.quantityTotal < 0);
  const errorId = `${baseId}-error`;

  return (
    <div className="space-y-3">
      {rows.map((tier, index) => {
        const nameId = `${baseId}-${tier.key}-name`;
        const priceId = `${baseId}-${tier.key}-price`;
        const qtyId = `${baseId}-${tier.key}-qty`;
        const humanIndex = index + 1;
        const priceInvalid = tier.priceMinor < 0;
        const quantityInvalid = tier.quantityTotal < 0;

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
                <Label htmlFor={priceId}>Price (minor units)</Label>
                <Input
                  id={priceId}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={tier.priceMinor}
                  onChange={(e) =>
                    updateTier(tier.key, { priceMinor: Math.max(0, Number(e.target.value)) })
                  }
                  aria-invalid={priceInvalid || undefined}
                  aria-describedby={priceInvalid ? errorId : undefined}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={qtyId}>Quantity</Label>
                <Input
                  id={qtyId}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={tier.quantityTotal}
                  onChange={(e) =>
                    updateTier(tier.key, { quantityTotal: Math.max(0, Number(e.target.value)) })
                  }
                  aria-invalid={quantityInvalid || undefined}
                  aria-describedby={quantityInvalid ? errorId : undefined}
                />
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
      {invalid && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          Price and quantity must not be negative.
        </p>
      )}
    </div>
  );
}
