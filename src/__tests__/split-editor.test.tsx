import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SplitEditor, type SplitRow } from '@/components/dashboard/split-editor';

/** A well-formed Stellar account address: `G` plus 55 base32 characters. */
const stellar = (char: string) => `G${char.repeat(55)}`;
const A = stellar('A');
const B = stellar('B');
const C = stellar('C');
const D = stellar('D');

const rows: SplitRow[] = [
  { walletAddress: A, percentage: 60 },
  { walletAddress: B, percentage: 40 },
];

/**
 * Stateful wrapper so a test can re-render with the rows onChange produced.
 * A controlled input with static props snaps back after every keystroke, so
 * tests that type need this rather than a bare `<SplitEditor />`.
 */
function Harness({
  initial,
  onChange,
}: {
  initial: SplitRow[];
  onChange?: (rows: SplitRow[]) => void;
}) {
  const [current, setCurrent] = useState(initial);
  return (
    <SplitEditor
      rows={current}
      onChange={(next) => {
        setCurrent(next);
        onChange?.(next);
      }}
    />
  );
}

describe('SplitEditor', () => {
  it('is controlled: editing a wallet address reports the updated rows', () => {
    const onChange = vi.fn();
    render(<Harness initial={rows} onChange={onChange} />);

    const wallets = screen.getAllByPlaceholderText('G...');
    expect(wallets).toHaveLength(2);

    fireEvent.change(wallets[0], { target: { value: C } });

    expect(onChange).toHaveBeenLastCalledWith([
      { walletAddress: C, percentage: 60 },
      { walletAddress: B, percentage: 40 },
    ]);
  });

  it('is controlled: editing a share reports the updated rows', async () => {
    const onChange = vi.fn();
    render(<Harness initial={rows} onChange={onChange} />);
    const user = userEvent.setup();

    const shares = screen.getAllByLabelText(/Share \d+ \(%\)/);
    expect(shares).toHaveLength(2);

    await user.clear(shares[1]);
    await user.type(shares[1], '50');

    expect(onChange).toHaveBeenLastCalledWith([
      { walletAddress: A, percentage: 60 },
      { walletAddress: B, percentage: 50 },
    ]);
  });

  it('adds a recipient row', async () => {
    const onChange = vi.fn();
    render(<SplitEditor rows={rows} onChange={onChange} />);
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Add recipient' }));

    expect(onChange).toHaveBeenLastCalledWith([
      ...rows,
      { walletAddress: '', percentage: 0 },
    ]);
  });

  it('removes a recipient row', async () => {
    const onChange = vi.fn();
    render(<SplitEditor rows={rows} onChange={onChange} />);
    const user = userEvent.setup();

    await user.click(screen.getAllByRole('button', { name: 'Remove' })[0]);

    expect(onChange).toHaveBeenLastCalledWith([rows[1]]);
  });

  it('never offers Remove when only one row remains', () => {
    render(
      <SplitEditor rows={[{ walletAddress: A, percentage: 100 }]} onChange={vi.fn()} />,
    );

    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
  });

  it('reports the running total and whether it balances', () => {
    render(<SplitEditor rows={rows} onChange={vi.fn()} />);

    expect(screen.getByText(/Total: 100\.00% \(balanced\)/)).toBeInTheDocument();
  });

  it('flags a split that does not total 100%', () => {
    render(
      <SplitEditor rows={[{ walletAddress: A, percentage: 30 }]} onChange={vi.fn()} />,
    );

    expect(screen.getByText(/must equal 100%/)).toBeInTheDocument();
  });

  it('keeps the surviving row bound to itself after a removal', async () => {
    // Regression: rows were keyed by array index. Removing row 0 left row 1
    // occupying index 0, so its inputs bound to the wrong record: editing
    // "wallet 2" edited wallet 1.
    render(<Harness initial={rows} />);
    const user = userEvent.setup();

    await user.click(screen.getAllByRole('button', { name: 'Remove' })[0]);

    const wallets = screen.getAllByPlaceholderText('G...');
    expect(wallets).toHaveLength(1);
    expect(screen.getByDisplayValue(B)).toBeInTheDocument();

    fireEvent.change(wallets[0], { target: { value: D } });

    expect(screen.getByDisplayValue(D)).toBeInTheDocument();
    expect(screen.queryByDisplayValue(A)).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue(B)).not.toBeInTheDocument();
  });

  describe('Stellar address validation (#1461)', () => {
    it('asks for a Stellar address, not a 0x address', () => {
      render(<SplitEditor rows={rows} onChange={vi.fn()} />);

      expect(screen.getAllByPlaceholderText('G...')).toHaveLength(2);
      expect(screen.queryByPlaceholderText('0x...')).not.toBeInTheDocument();
    });

    it('accepts a well-formed Stellar address', () => {
      render(<SplitEditor rows={rows} onChange={vi.fn()} />);

      expect(screen.queryByText(/valid Stellar address/)).not.toBeInTheDocument();
      expect(screen.getByLabelText('Wallet address 1')).not.toHaveAttribute(
        'aria-invalid',
      );
    });

    it.each([
      ['an EVM address', `0x${'a'.repeat(40)}`],
      ['a Stellar secret key', `S${'A'.repeat(55)}`],
      ['too short', `G${'A'.repeat(54)}`],
      ['too long', `G${'A'.repeat(56)}`],
      ['lowercase', `G${'a'.repeat(55)}`],
      ['characters outside base32', `G${'1'.repeat(55)}`],
    ])('rejects %s', (_label, address) => {
      render(
        <SplitEditor
          rows={[{ walletAddress: address, percentage: 100 }]}
          onChange={vi.fn()}
        />,
      );

      expect(screen.getByRole('alert')).toHaveTextContent(/valid Stellar address/);
      expect(screen.getByLabelText('Wallet address 1')).toHaveAttribute(
        'aria-invalid',
        'true',
      );
    });

    it('does not nag about an address that has not been typed yet', () => {
      render(
        <SplitEditor rows={[{ walletAddress: '', percentage: 0 }]} onChange={vi.fn()} />,
      );

      expect(screen.queryByText(/valid Stellar address/)).not.toBeInTheDocument();
    });

    it('shows the error for a partial address and clears it once valid', () => {
      render(<Harness initial={[{ walletAddress: '', percentage: 100 }]} />);

      fireEvent.change(screen.getByLabelText('Wallet address 1'), {
        target: { value: 'GAAA' },
      });
      expect(screen.getByText(/valid Stellar address/)).toBeInTheDocument();

      fireEvent.change(screen.getByLabelText('Wallet address 1'), {
        target: { value: A },
      });
      expect(screen.queryByText(/valid Stellar address/)).not.toBeInTheDocument();
    });
  });

  describe('share validation (#1462)', () => {
    it('flags a typed negative share and does not read as balanced', () => {
      render(<Harness initial={rows} />);

      // `min={0}` only affects the spinner and native validity, never typing.
      const shares = screen.getAllByLabelText(/Share \d+ \(%\)/);
      fireEvent.change(shares[1], { target: { value: '-5' } });

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Share must be between 0 and 100.',
      );
      expect(shares[1]).toHaveAttribute('aria-invalid', 'true');
      expect(screen.queryByText(/\(balanced\)/)).not.toBeInTheDocument();
    });

    it('does not call 150 + -50 balanced even though the total is 100', () => {
      render(
        <SplitEditor
          rows={[
            { walletAddress: A, percentage: 150 },
            { walletAddress: B, percentage: -50 },
          ]}
          onChange={vi.fn()}
        />,
      );

      expect(screen.getByText(/Total: 100\.00%/)).toBeInTheDocument();
      expect(screen.queryByText(/\(balanced\)/)).not.toBeInTheDocument();
      expect(
        screen.getByText(/each share must be between 0 and 100/),
      ).toBeInTheDocument();
      expect(screen.getAllByRole('alert')).toHaveLength(2);
    });

    it('flags a share above 100', () => {
      render(
        <SplitEditor rows={[{ walletAddress: A, percentage: 101 }]} onChange={vi.fn()} />,
      );

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Share must be between 0 and 100.',
      );
    });

    it.each([0, 100])('accepts the boundary value %s', (value) => {
      render(
        <SplitEditor
          rows={[{ walletAddress: A, percentage: value }]}
          onChange={vi.fn()}
        />,
      );

      expect(
        screen.queryByText('Share must be between 0 and 100.'),
      ).not.toBeInTheDocument();
    });
  });
});
