# Duga Confidential

**Encrypted prediction markets on BNB Chain.** You bet YES or NO, and your side and stake stay encrypted with Zama's fully homomorphic encryption (FHE) until the market resolves. The contract adds up encrypted bets without ever decrypting them. Nobody (other bettors, bots, validators, or the operator) can see the running pools, so nobody can copy-trade, front-run or herd. At resolution only the two aggregate totals are decrypted, with the proof checked on-chain. Payouts are computed on ciphertexts, and only you can decrypt yours.

- Live app: https://duga-confidential.vercel.app
- Video pitch (3 min): https://github.com/profit44/duga-confidential/releases/download/v0.1.0/duga-confidential-pitch.mp4
- Built for the **BNB Chain Privacy Hackathon** (HackQuest), Zama track and Four.meme track
- Prior work: this concept extends the author's earlier Solana project [Duga](https://github.com/profit44/duga), a public prediction market. **All code here is new**, written for BNB Chain and Zama during the hackathon.

## Why confidentiality is essential, not a feature

On a public prediction market every position is a signal. Whales get copy-traded, late bettors read the pools and pile onto the favourite, and bots front-run. On meme coins this is worse: a big "this token graduates" bet is market-moving information, and the people placing such bets are often insiders that others watch. If the positions were public, the market would stop measuring belief and start measuring who is watching whom. Duga Confidential would be pointless with public data. Encryption is what makes the odds honest.

## How it works

1. **Faucet**: get 1,000 **cUSDm**, a confidential test stablecoin (ERC-7984-style, encrypted euint64 balances, no value).
2. **Allow market**: call setOperator(market, until), the ERC-7984 operator pattern.
3. **Encrypt & bet**: the browser encrypts (side: ebool, amount: euint64) under one ZK input proof with the Zama SDK. The contract:
   - pulls the encrypted stake (if your balance is too low it moves an encrypted 0, with no revert, so there is no balance leak);
   - adds it homomorphically to the encrypted YES or NO pool using FHE.select, so the side is never branched on in the clear;
   - grants only you ACL rights to decrypt your position.
4. **Resolve**: after close the resolver (or the trustless OpenFour adapter, see below) sets the outcome. The pools are packed into one euint128 = (yes << 64) | no and marked publicly decryptable.
5. **Publish totals**: anyone relays the Zama KMS threshold decryption, and FHE.checkSignatures verifies it on-chain, so a forged total reverts.
6. **Claim**: payout = stake × totalPool / winningPool, computed on encrypted values (FHE.mul and FHE.div by public scalars) and paid as an encrypted transfer. **Losers claim too and receive an encrypted 0**, through the same function and event, so claims don't reveal who won.

## Threat model (summary; full version in [THREAT_MODEL.md](./THREAT_MODEL.md))

| Data | State | Who can decrypt |
|---|---|---|
| Your side, your stake | encrypted | you only (EIP-712 permit and user decryption) |
| Running YES/NO pools | encrypted while open | nobody; only the contract computes on them |
| Final YES/NO totals | decrypted once at resolution | public (KMS proof verified on-chain) |
| Your payout and cUSDm balance | encrypted | you only |
| That you bet or claimed, and when; bet count | **public** | everyone |

## Four.meme track: private conviction on meme-coin outcomes

- **OpenFourGraduationResolver** (contracts/OpenFourGraduationResolver.sol) creates markets like "will this OpenFour / four.meme token graduate (migrate liquidity) before close?". It settles them **permissionlessly** by reading the token's own tokenPhase() through Four.meme's published IOpenFourToken interface (enum copied verbatim from [openfour-docs](https://github.com/four-meme-community/openfour-docs), MIT). No human resolver is needed.
- OpenFour core is deployed on BSC **mainnet** only, so on testnet the token is **MockOpenFourToken, a clearly labelled simulation** whose phase is set by the deployer. On mainnet the adapter points at real OpenFour tokens without code changes.
- What stays private: who believes a token will graduate, and how strongly. What is public: the market, the bettor count, and the final totals. How others verify the rules: open-source contracts, on-chain resolution from the token phase, and the KMS proof checked on-chain.

## Test it in 60 seconds

**No wallet:** open the live app → tab ① *Simulator*. Place an encrypted bet, then compare "what only you see" with "what everyone sees". Resolve the market and claim.

**On BSC testnet:** tab ② *Live*. Connect MetaMask (chain 97, tBNB from a faucet), then do 1 *Get cUSDm* → 2 *Allow market* → *Bet YES/NO (encrypted)* → *🔓 My position* → after close: *Settle / Resolve* → *Publish decrypted totals* → *Claim*.

**Locally (Zama FHEVM cleartext stack):**
~~~bash
cd contracts && npm install && npx hardhat test       # 10 tests
cd ../web && npm install && npm run dev                 # http://localhost:3000
~~~

## Contracts (BSC testnet, chain 97)

See [web/lib/deployments.json](./web/lib/deployments.json) (the app reads it).

| Contract | Address |
|---|---|
| ConfidentialUSDMock (cUSDm) | DEPLOY_PENDING |
| DugaConfidentialMarket | DEPLOY_PENDING |
| OpenFourGraduationResolver | DEPLOY_PENDING |
| MockOpenFourToken (simulated) | DEPLOY_PENDING |

Deploy and run end-to-end on testnet:
~~~bash
cd contracts
export BSC_TESTNET_PRIVATE_KEY=...    # a dedicated testnet-only key
npx hardhat run scripts/deploy.ts --network bscTestnet
npx hardhat run scripts/e2e-testnet.ts --network bscTestnet   # faucet → encrypted bet → user-decrypt → settle → KMS public decrypt → publish → claim → decrypt payout
~~~

## Tests (10 passing on Zama's local FHEVM stack)

- faucet balance is decryptable only by its holder
- full flow: encrypted bets, hidden pools (public decryption rejected while open), aggregate reveal, exact parimutuel payouts (375/125/0), double-claim rejected
- an over-balance bet stakes 0 silently (no revert, so no balance oracle)
- no operator → bet reverts
- forged decryption cleartexts are rejected by FHE.checkSignatures
- nobody on the winning side → everyone refunded
- void after grace → refunds; multiple bets accumulate per side
- BetPlaced events carry no side or amount
- OpenFour resolver: YES from the Migrated phase, only after close, permissionless; NO when still Trading

## Stack

Solidity 0.8.27 · @fhevm/solidity 0.14 (ZamaEthereumConfig resolves the BSC testnet coprocessor for chain 97) · Hardhat 3 and @fhevm/hardhat-plugin-v3 · Next.js 15 · viem · @fhevm/sdk (bscTestnet chain, relayer.testnet.zama.org).

## Mainnet readiness and next milestones

- Swap cUSDm for Zama's official confidential stablecoin wrappers (cUSDT/cUSDC, ERC-7984) via the IConfidentialToken interface.
- Oracle resolution (UMA/Chainlink) for non-OpenFour markets. Minimum-participant threshold before reveal. Batched/relayed bets to hide timing.
- Protocol fee (encrypted), market creation bonds, audit.

## Status / honesty notes

- Simulated or mocked parts: cUSDm (test token), MockOpenFourToken (simulated meme-token phase), and the simulator tab (in-browser model of the contract).
- **BSC testnet deployment: PENDING.** The deployer address `0xd3BaFf6C3a72de88b3Df5B42713C294A00132DB6` (a dedicated testnet-only key) is waiting for tBNB from a faucet. Until then the Live tab shows "not deployed" and the addresses above read DEPLOY_PENDING. Everything else is complete: contracts, 10 passing tests on the local FHEVM stack, the frontend, and the deploy/e2e scripts.
- The Live tab's browser FHE calls (@fhevm/sdk encrypt/user-decrypt/public-decrypt against relayer.testnet.zama.org) compile, but they are not yet exercised end-to-end on testnet.

License: MIT.
