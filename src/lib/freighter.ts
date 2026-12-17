import { getNetwork, requestAccess, signTransaction } from '@stellar/freighter-api';

/**
 * Freighter access through the official `@stellar/freighter-api` package.
 * Current Freighter no longer injects `window.freighterApi` / `getPublicKey`.
 */
const PASSPHRASES: Record<string, string> = {
  testnet: 'Test SDF Network ; September 2015',
  mainnet: 'Public Global Stellar Network ; September 2015',
  public: 'Public Global Stellar Network ; September 2015',
};

/** Rethrow a Freighter error, keeping its code (4001 means the user rejected). */
function fail(error: { code?: number; message?: string }): never {
  throw Object.assign(new Error(error.message ?? 'The Freighter request failed'), {
    code: error.code,
  });
}

export interface FreighterWallet {
  getPublicKey(): Promise<string>;
  getNetwork(): Promise<string>;
  signTransaction(
    xdr: string,
    options?: { network?: string; address?: string },
  ): Promise<{ signedTxXdr?: string; error?: string }>;
}

export function freighterWallet(): FreighterWallet | null {
  if (typeof window === 'undefined') return null;
  return {
    async getPublicKey() {
      const result = await requestAccess();
      if (result.error) fail(result.error);
      return result.address;
    },
    async getNetwork() {
      const result = await getNetwork();
      if (result.error) fail(result.error);
      return result.network;
    },
    async signTransaction(xdr, options = {}) {
      const result = await signTransaction(xdr, {
        address: options.address,
        networkPassphrase: options.network
          ? PASSPHRASES[options.network.toLowerCase()]
          : undefined,
      });
      if (result.error) fail(result.error);
      return { signedTxXdr: result.signedTxXdr };
    },
  };
}
