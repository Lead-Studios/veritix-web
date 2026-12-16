import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { TierEditor, formatPrice, parsePrice } from '@/components/dashboard/tier-editor';
import { MIN_TIER_QUANTITY, ticketTierInputSchema } from '@/lib/event-schema';

const tiers = [{ name: 'General', priceMinor: 5000, quantityTotal: 100 }];

describe('parsePrice / formatPrice (#1463)', () => {
  it.each([
    ['25', 2500],
    ['25.5', 2550],
    ['25.50', 2550],
    ['0', 0],
    ['0.01', 1],
    ['.5', 50],
    ['25.', 2500],
    // Float maths would give 1998.9999999999998 here.
    ['19.99', 1999],
    ['1.15', 115],
    ['  7.25 ', 725],
  ])('converts %s to %i minor units', (text, minor) => {
    expect(parsePrice(text)).toBe(minor);
  });

  it.each(['', '.', '-5', '1.234', '1,50', 'abc', '1e3', '12.5.0'])(
    'rejects %j',
    (text) => {
      expect(parsePrice(text)).toBeNull();
    },
  );

  it('formats minor units as a two-decimal price', () => {
    expect(formatPrice(5000)).toBe('50.00');
    expect(formatPrice(1999)).toBe('19.99');
    expect(formatPrice(5)).toBe('0.05');
    expect(formatPrice(0)).toBe('0.00');
  });
});

describe('TierEditor price', () => {
  it('shows a decimal price and no longer talks about minor units', () => {
    render(<TierEditor tiers={tiers} onChange={vi.fn()} />);

    expect(screen.queryByText(/minor units/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText('Price')).toHaveValue('50.00');
  });

  it('converts a typed decimal price to minor units for the parent', () => {
    const onChange = vi.fn();
    render(<TierEditor tiers={tiers} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('Price'), { target: { value: '19.99' } });

    expect(onChange).toHaveBeenLastCalledWith([
      { name: 'General', priceMinor: 1999, quantityTotal: 100 },
    ]);
  });

  it('does not leak the editor-only price text to the parent', () => {
    const onChange = vi.fn();
    render(<TierEditor tiers={tiers} onChange={onChange} />);

    fireEvent.change(screen.getByLabelText('Price'), { target: { value: '12' } });

    const [reported] = onChange.mock.lastCall![0];
    expect(Object.keys(reported).sort()).toEqual(['name', 'priceMinor', 'quantityTotal']);
  });

  it('keeps a half-typed price as typed', () => {
    render(<TierEditor tiers={tiers} onChange={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Price'), { target: { value: '12.' } });

    expect(screen.getByLabelText('Price')).toHaveValue('12.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each(['-5', '1.234', 'abc', ''])(
    'flags %j and blocks it from the parent',
    (text) => {
      const onChange = vi.fn();
      render(<TierEditor tiers={tiers} onChange={onChange} />);

      fireEvent.change(screen.getByLabelText('Price'), { target: { value: text } });

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Enter a price like 25 or 25.50.',
      );
      expect(screen.getByLabelText('Price')).toHaveAttribute('aria-invalid', 'true');
      // NaN fails the schema's integer check, so submit cannot go through.
      const [reported] = onChange.mock.lastCall![0];
      expect(
        ticketTierInputSchema.safeParse({ ...reported, currency: 'USD' }).success,
      ).toBe(false);
    },
  );
});

describe('TierEditor quantity (#1464)', () => {
  it('uses the schema minimum as the input min', () => {
    render(<TierEditor tiers={tiers} onChange={vi.fn()} />);

    expect(MIN_TIER_QUANTITY).toBe(1);
    expect(screen.getByLabelText('Quantity')).toHaveAttribute('min', '1');
  });

  it('shows the error straight away for a new tier, which starts at 0', () => {
    render(<TierEditor tiers={tiers} onChange={vi.fn()} />);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add tier' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Quantity must be at least 1.');
    expect(screen.getAllByLabelText('Quantity')[1]).toHaveAttribute(
      'aria-invalid',
      'true',
    );
  });

  it('flags an explicit 0 and a negative number', () => {
    render(<TierEditor tiers={tiers} onChange={vi.fn()} />);
    const qty = screen.getByLabelText('Quantity');

    fireEvent.change(qty, { target: { value: '0' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Quantity must be at least 1.');

    fireEvent.change(qty, { target: { value: '-3' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Quantity must be at least 1.');
  });

  it('flags a fractional quantity, which the schema also rejects', () => {
    render(<TierEditor tiers={tiers} onChange={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '2.5' } });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Quantity must be a whole number.',
    );
  });

  it('clears the error once the quantity is 1 or more', () => {
    render(<TierEditor tiers={tiers} onChange={vi.fn()} />);
    const qty = screen.getByLabelText('Quantity');

    fireEvent.change(qty, { target: { value: '0' } });
    expect(screen.getByRole('alert')).toBeInTheDocument();

    fireEvent.change(qty, { target: { value: '1' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(qty).not.toHaveAttribute('aria-invalid');
  });

  it('agrees with the schema on what counts as a valid quantity', () => {
    const base = { name: 'General', priceMinor: 0, currency: 'USD' };

    expect(ticketTierInputSchema.safeParse({ ...base, quantityTotal: 0 }).success).toBe(
      false,
    );
    expect(ticketTierInputSchema.safeParse({ ...base, quantityTotal: 1 }).success).toBe(
      true,
    );
  });
});
