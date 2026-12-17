/**
 * Fiat to XLM conversion for checkout and order creation.
 *
 * Tier prices are integer USD minor units (cents); Stellar amounts are stroops
 * (1 XLM = 10,000,000 stroops). The rate is a quoted XLM-per-USD value from
 * `NEXT_PUBLIC_XLM_PER_USD`, so the client display and the server-computed
 * order amount always use the same number.
 */
const STROOPS_PER_XLM = 10_000_000;
const DEFAULT_XLM_PER_USD = 10;

export function xlmPerUsd(): number {
  const rate = Number(process.env.NEXT_PUBLIC_XLM_PER_USD);
  return Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_XLM_PER_USD;
}

export function usdMinorToStroops(minor: number): bigint {
  return BigInt(Math.round((minor / 100) * xlmPerUsd() * STROOPS_PER_XLM));
}
