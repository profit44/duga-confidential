# Duga Confidential: threat model

## Assets and actors
- **Bettor**: wants their side, stake, payout and balance hidden from everyone else.
- **Other bettors / MEV bots / copy-traders**: want to read positions and pools to front-run, copy or herd.
- **Operator / market creator / resolver**: must not be able to see positions or fake outcomes and totals.
- **Validators / RPC providers / indexers**: see all transactions and calldata.
- **Zama protocol**: coprocessors (compute on ciphertexts) and the KMS (threshold decryption network).

## What is encrypted and who can decrypt it

| Data | On-chain form | Who can decrypt | When |
|---|---|---|---|
| Side (YES/NO) | ebool input → folded into euint64 via FHE.select | the bettor only (ACL: FHE.allow(pos, bettor)) | any time, via EIP-712-signed user decryption |
| Stake | euint64 | the bettor only | any time |
| Position per side | euint64 yes / euint64 no | the bettor only | any time |
| Running YES / NO pools | euint64 | **nobody** (only the contract has ACL rights) | never individually |
| Final totals | euint128 packed (yes<<64 \| no) | **public** after resolve() calls FHE.makePubliclyDecryptable | once, after close |
| Payout | euint64 computed as stake·pool/winPool | the bettor only | after claim |
| cUSDm balance | euint64 | the holder only | any time |

## What still leaks (honest list)
1. **Participation and timing.** The tx placeBet(market, …) from your address is public. So is claim().
2. **Bet count per market** (a public counter; it is derivable from txs anyway).
3. **Final aggregate totals** at resolution, by design, so payouts are verifiable. If you were the only YES bettor, the YES total equals your stake. Mitigations, planned: a minimum number of participants before reveal, and dummy/zero bets through a relayer.
4. **Gas usage** is roughly constant per path. We avoid data-dependent branching on encrypted values (FHE.select for side, a zero-transfer instead of a revert for insufficient balance).
5. **Faucet mints** are public amounts (it's a faucet).
6. **Front-end / RPC metadata** (IP address). Not addressed here. A mixnet RPC (e.g. Nym) would be the fix.

## Attacks considered and mitigations
| Attack | Mitigation |
|---|---|
| Probe someone's balance with failing bets | Insufficient balance transfers an encrypted 0, with no revert |
| Infer winners from claims | Losers claim an encrypted 0 through the same function and event |
| Resolver fakes the totals | Totals are only accepted with KMS signatures (FHE.checkSignatures); forged cleartexts revert (tested) |
| Resolver picks a wrong outcome | Trusted in generic markets (MVP). For four.meme graduation markets the outcome is read on-chain from the OpenFour token phase by a permissionless adapter |
| Resolver disappears | voidMarket after a 3-day grace period, by anyone; everyone is refunded |
| Replay someone's ciphertext | Inputs are bound to (contract, user) by the ZK input proof |
| Market contract misuse of the token | The ERC-7984 operator approval is time-bounded (setOperator(market, until)) |
| Overflow in payout | stake·pool is computed in euint128; pools are bounded by test-token supply (documented limit: pool < 2^64) |

## Trust assumptions
- Zama coprocessors compute correctly. The KMS threshold network does not collude to decrypt (honest-majority MPC).
- BSC testnet liveness. The resolver is trusted for non-OpenFour markets in this MVP.

## Verifying the rules
- Contracts are open source (MIT). All lifecycle events are public: MarketCreated, BetPlaced (no side or amount), MarketResolved, TotalsPublished, Claimed.
- Anyone can recompute every payout from the published totals and their own decrypted stake.
