'use client';
// Thin wrapper over the Zama SDK (@fhevm/sdk) for BSC testnet. Loaded lazily (WASM) only in Live mode.
import type { PublicClient, WalletClient } from 'viem';

let clientPromise: Promise<any> | null = null;

export async function getFhe(publicClient: PublicClient) {
  if (!clientPromise) {
    clientPromise = (async () => {
      const sdk: any = await import('@fhevm/sdk/viem');
      const chains: any = await import('@fhevm/sdk/chains');
      await sdk.initFhevmRuntime();
      return sdk.createFhevmClient({ publicClient, chain: chains.bscTestnet });
    })();
  }
  return clientPromise;
}

export async function encryptBet(publicClient: PublicClient, market: string, user: string, yes: boolean, amount: bigint) {
  const fhe = await getFhe(publicClient);
  const res = await fhe.encryptValues({
    values: [ { type: 'ebool', value: yes }, { type: 'euint64', value: amount } ],
    contractAddress: market,
    userAddress: user,
  });
  return { side: res.encryptedValues[0], amount: res.encryptedValues[1], proof: res.inputProof };
}

let permitCache: { key: string; kp: any; permit: any } | null = null;

/** User decryption: the wallet signs an EIP-712 permit; the KMS re-encrypts to a browser-only transport key. */
export async function userDecrypt(publicClient: PublicClient, wallet: WalletClient, user: string, contracts: string[], handles: { handle: string; contract: string }[]) {
  const fhe = await getFhe(publicClient);
  const key = user + contracts.join(',');
  if (!permitCache || permitCache.key !== key) {
    const kp = await fhe.generateTransportKeyPair();
    const permit = await fhe.signDecryptionPermit({
      contractAddresses: contracts,
      startTimestamp: Math.floor(Date.now() / 1000),
      durationSeconds: 86400,
      signerAddress: user,
      signer: wallet,
      transportKeyPair: kp,
    });
    permitCache = { key, kp, permit };
  }
  const out: bigint[] = [];
  for (const h of handles) {
    if (/^0x0+$/.test(h.handle)) { out.push(0n); continue; }
    const v = await fhe.decryptValue({ encryptedValue: h.handle, contractAddress: h.contract, transportKeyPair: permitCache.kp, signedPermit: permitCache.permit });
    out.push(BigInt((v as any).value ?? v));
  }
  return out;
}

export async function publicDecryptWithProof(publicClient: PublicClient, handle: string) {
  const fhe = await getFhe(publicClient);
  return fhe.decryptPublicValuesWithSignatures({ encryptedValues: [handle] });
}
