'use client';
import { useEffect, useMemo, useState } from 'react';
import { createPublicClient, createWalletClient, custom, http, type Hex } from 'viem';
import { bscTestnet } from 'viem/chains';
import { marketAbi, resolverAbi, tokenAbi } from '../lib/abi';
import { DEPLOYED, EXPLORER, MARKET, RESOLVER, RPC_URL, STATUS, TOKEN, UNIT, short } from '../lib/config';

type Tab = 'sim' | 'live' | 'threat';

export default function Home() {
  const [tab, setTab] = useState<Tab>('sim');
  return (
    <div className="wrap">
      <header className="top">
        <div className="logo">Duga <span>Confidential</span></div>
        <div className="row">
          <span className="pill">BNB Smart Chain testnet</span>
          <span className="pill">Zama FHE</span>
          <a className="pill" href="https://github.com/profit44/duga-confidential" target="_blank">GitHub</a>
        </div>
      </header>
      <section className="hero">
        <h1>Bet on what you believe, not on what everyone can see.</h1>
        <p>A YES/NO prediction market where your <b>side</b> and <b>stake</b> are encrypted with fully homomorphic encryption.
          The contract adds up encrypted bets without decrypting them. While the market is open nobody can read the pools, so nobody can copy-trade, front-run or herd.
          At resolution only the two <b>aggregate</b> totals are decrypted. Payouts are computed on ciphertexts and only you can decrypt yours.</p>
      </section>
      <div className="tabs">
        <button className={'tab ' + (tab === 'sim' ? 'on' : '')} onClick={() => setTab('sim')}>① Try it (simulator, no wallet)</button>
        <button className={'tab ' + (tab === 'live' ? 'on' : '')} onClick={() => setTab('live')}>② Live on BSC testnet</button>
        <button className={'tab ' + (tab === 'threat' ? 'on' : '')} onClick={() => setTab('threat')}>③ Threat model</button>
      </div>
      {tab === 'sim' && <Simulator />}
      {tab === 'live' && <Live />}
      {tab === 'threat' && <Threat />}
      <footer>
        Duga Confidential extends the author&apos;s earlier Solana project <a href="https://github.com/profit44/duga" target="_blank">Duga</a> with new code on BNB Chain and Zama.
        cUSDm is a test token with no value. Four.meme markets use simulated token data. Built for the BNB Chain Privacy Hackathon (Zama and Four.meme tracks).
      </footer>
    </div>
  );
}

/* -------------------------------------------------- simulator: mirrors DugaConfidentialMarket.sol */
const PRESETS = [
  { q: 'Will $FROGBNB (four.meme, simulated) graduate its bonding curve to PancakeSwap within 24h?', cat: 'four.meme' },
  { q: 'Will $GIO (four.meme, simulated) reach 500 holders before close?', cat: 'four.meme' },
  { q: 'Will BNB close above $1,000 on Friday? (demo)', cat: 'crypto' },
];
type SimBet = { who: string; yes: boolean; amt: bigint; handle: string };
const rndHandle = () => '0x' + Array.from(crypto.getRandomValues(new Uint8Array(32))).map((b) => b.toString(16).padStart(2, '0')).join('');
const fmt = (v: bigint) => (Number(v) / 1e6).toLocaleString(undefined, { maximumFractionDigits: 2 });

function Simulator() {
  const [preset, setPreset] = useState(0);
  const [bets, setBets] = useState<SimBet[]>([]);
  const [yes, setYes] = useState(true);
  const [amt, setAmt] = useState('50');
  const [bal, setBal] = useState(1000n * UNIT);
  const [phase, setPhase] = useState<'open' | 'resolved' | 'claimed'>('open');
  const [outcome, setOutcome] = useState(true);
  const [log, setLog] = useState<string[]>([]);
  const push = (s: string) => setLog((l) => [s, ...l]);

  useEffect(() => {
    // three simulated anonymous bettors
    const seed: SimBet[] = [
      { who: '0x7a3c…e19b', yes: true, amt: 120n * UNIT, handle: rndHandle() },
      { who: '0x51d0…02aa', yes: false, amt: 260n * UNIT, handle: rndHandle() },
      { who: '0xc94e…7f31', yes: true, amt: 40n * UNIT, handle: rndHandle() },
    ];
    setBets(seed); setBal(1000n * UNIT); setPhase('open'); setLog([]);
    seed.forEach((b, i) => push('BetPlaced(market=' + preset + ', bettor=' + b.who + ', #' + (i + 1) + ')  side=?  amount=?'));
  }, [preset]);

  const mine = bets.filter((b) => b.who === 'you');
  const myYes = mine.filter((b) => b.yes).reduce((a, b) => a + b.amt, 0n);
  const myNo = mine.filter((b) => !b.yes).reduce((a, b) => a + b.amt, 0n);
  const totYes = bets.filter((b) => b.yes).reduce((a, b) => a + b.amt, 0n);
  const totNo = bets.filter((b) => !b.yes).reduce((a, b) => a + b.amt, 0n);
  const pool = totYes + totNo;
  const win = outcome ? totYes : totNo;
  const myStake = outcome ? myYes : myNo;
  const myPayout = win === 0n ? myYes + myNo : (myStake * pool) / win;

  function placeBet() {
    const a = BigInt(Math.round(Number(amt) * 1e6));
    if (phase !== 'open' || a <= 0n) return;
    // like the contract: an over-balance bet moves 0 and never reverts (no balance leak)
    const staked = a <= bal ? a : 0n;
    const h = rndHandle();
    setBal(bal - staked);
    setBets([...bets, { who: 'you', yes, amt: staked, handle: h }]);
    push('BetPlaced(market=' + preset + ', bettor=0xYou…, #' + (bets.length + 1) + ')  side=?  amount=?  ciphertext ' + h.slice(0, 18) + '…');
  }
  function resolve(o: boolean) {
    setOutcome(o); setPhase('resolved');
    const tY = totYes, tN = totNo;
    push('MarketResolved(outcome=' + (o ? 'YES' : 'NO') + ')  → KMS public decryption of the packed aggregate');
    push('TotalsPublished(yesPool=' + fmt(tY) + ', noPool=' + fmt(tN) + ')  ← verified on-chain with FHE.checkSignatures');
  }
  function claimAll() {
    setPhase('claimed');
    const who = Array.from(new Set(bets.map((b) => b.who)));
    who.forEach((w) => push('Claimed(market=' + preset + ', bettor=' + (w === 'you' ? '0xYou…' : w) + ')  payout=?  (winners and losers emit the same event)'));
    setBal((b) => b + myPayout);
  }

  return (
    <>
      <div className="banner">SIMULATION. Runs in your browser and mirrors the contract&apos;s logic (same parimutuel maths, same events) so you can feel the privacy model without a wallet. The real contracts are in the Live tab and the repo.</div>
      <div className="card">
        <div className="row">
          <select className="in" style={{ width: 'auto', maxWidth: '100%' }} value={preset} onChange={(e) => setPreset(Number(e.target.value))}>
            {PRESETS.map((p, i) => <option key={i} value={i}>{p.q}</option>)}
          </select>
          <span className="pill">{PRESETS[preset].cat}</span>
          <span className="pill">status: {phase === 'open' ? 'Open' : 'Settled'}</span>
        </div>
      </div>
      <div className="grid" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>🔓 What only YOU can see (your wallet decrypts it)</h3>
          <div className="row"><span className="mute">cUSDm balance:</span> <b>{fmt(bal)}</b></div>
          {phase === 'open' && (
            <>
              <div className="row">
                <button className={'side yes ' + (yes ? 'on' : '')} onClick={() => setYes(true)}>YES</button>
                <button className={'side no ' + (!yes ? 'on' : '')} onClick={() => setYes(false)}>NO</button>
                <input className="in" value={amt} onChange={(e) => setAmt(e.target.value)} /> <span className="mute">cUSDm</span>
                <button className="b" onClick={placeBet}>Encrypt &amp; bet</button>
              </div>
              <div className="small mute">Side and amount are encrypted in the browser with one zero-knowledge input proof before the transaction is sent.</div>
            </>
          )}
          <div className="row"><span className="mute">My position:</span> <span className="yes">YES {fmt(myYes)}</span> · <span className="no">NO {fmt(myNo)}</span></div>
          {phase !== 'open' && <div className="row"><span className="mute">My payout:</span> <b>{fmt(myPayout)} cUSDm</b> {myPayout === 0n && <span className="mute small">(you lost, but nobody else can tell)</span>}</div>}
          {phase === 'open' && (
            <div className="row"><span className="mute small">Resolver:</span>
              <button className="b g" onClick={() => resolve(true)}>Close &amp; resolve YES</button>
              <button className="b g" onClick={() => resolve(false)}>Close &amp; resolve NO</button></div>
          )}
          {phase === 'resolved' && <div className="row"><button className="b" onClick={claimAll}>Everyone claims</button></div>}
        </div>
        <div className="card">
          <h3>👀 What EVERYONE else sees (chain, validators, bots, the operator)</h3>
          <div className="row"><span className="mute">YES pool:</span> {phase === 'open' ? <span className="mono enc">{'🔒 ' + (bets[0]?.handle.slice(0, 22) ?? '') + '…'}</span> : <b className="yes">{fmt(totYes)}</b>}</div>
          <div className="row"><span className="mute">NO pool:</span> {phase === 'open' ? <span className="mono enc">{'🔒 ' + (bets[1]?.handle.slice(0, 22) ?? '') + '…'}</span> : <b className="no">{fmt(totNo)}</b>}</div>
          {phase !== 'open' && <div className="bar"><i style={{ width: (pool ? Number((totYes * 100n) / pool) : 50) + '%', background: 'var(--yes)' }} /><i style={{ flex: 1, background: 'var(--no)' }} /></div>}
          <div className="row"><span className="mute">Bets placed:</span> <b>{bets.length}</b> <span className="small mute">(the count is public: transactions exist)</span></div>
          <div className="log mono">{log.map((l, i) => <div key={i}>{l}</div>)}</div>
        </div>
      </div>
    </>
  );
}

/* -------------------------------------------------- live mode: BSC testnet */
type M = { id: number; question: string; category: string; closeTime: bigint; resolver: string; status: number; outcomeYes: boolean; betCount: number; clearYes: bigint; clearNo: bigint; pools: readonly Hex[] };

function Live() {
  const pc = useMemo(() => createPublicClient({ chain: bscTestnet, transport: http(RPC_URL) }), []);
  const [markets, setMarkets] = useState<M[]>([]);
  const [acct, setAcct] = useState<string>('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState<Record<number, string>>({});
  const [bal, setBal] = useState('');
  const [amt, setAmt] = useState('25');

  async function load() {
    if (!DEPLOYED) return;
    const n = Number(await pc.readContract({ address: MARKET as Hex, abi: marketAbi, functionName: 'marketCount' }));
    const out: M[] = [];
    for (let i = n - 1; i >= 0 && out.length < 12; i--) {
      const m = await pc.readContract({ address: MARKET as Hex, abi: marketAbi, functionName: 'getMarket', args: [BigInt(i)] });
      const pools = await pc.readContract({ address: MARKET as Hex, abi: marketAbi, functionName: 'getEncryptedPools', args: [BigInt(i)] });
      out.push({ id: i, question: m[0], category: m[1], closeTime: m[2], resolver: m[3], status: m[5], outcomeYes: m[6], betCount: m[7], clearYes: m[8], clearNo: m[9], pools });
    }
    setMarkets(out);
  }
  useEffect(() => { load().catch((e) => setMsg(String(e?.shortMessage ?? e))); }, []);

  function wallet() {
    const eth = (globalThis as any).ethereum;
    if (!eth) throw new Error('No injected wallet found (MetaMask / Rabby / OKX / Binance Web3 Wallet).');
    return createWalletClient({ chain: bscTestnet, transport: custom(eth) });
  }
  async function connect() {
    try {
      const w = wallet();
      const [a] = await w.requestAddresses();
      try { await w.switchChain({ id: 97 }); } catch { await w.addChain({ chain: bscTestnet }); }
      setAcct(a);
    } catch (e: any) { setMsg(e?.shortMessage ?? e?.message ?? String(e)); }
  }
  async function run(label: string, fn: () => Promise<any>) {
    setBusy(true); setMsg(label + '…');
    try { const r = await fn(); setMsg(label + ' ✓' + (typeof r === 'string' && r.startsWith('0x') ? ' tx ' + r : '')); await load(); }
    catch (e: any) { setMsg(label + ' failed: ' + (e?.shortMessage ?? e?.message ?? String(e))); }
    finally { setBusy(false); }
  }
  async function send(address: string, abi: any, functionName: string, args: any[]) {
    const w = wallet();
    const hash = await w.writeContract({ account: acct as Hex, chain: bscTestnet, address: address as Hex, abi, functionName, args } as any);
    await pc.waitForTransactionReceipt({ hash });
    return hash;
  }
  const faucet = () => run('Faucet 1,000 cUSDm', () => send(TOKEN, tokenAbi, 'faucet', []));
  const operator = () => run('Allow market as operator (30 days)', () => send(TOKEN, tokenAbi, 'setOperator', [MARKET, BigInt(Math.floor(Date.now() / 1000) + 30 * 86400)]));
  const bet = (id: number, yes: boolean) => run('Encrypt & bet', async () => {
    const { encryptBet } = await import('../lib/fhe');
    const e = await encryptBet(pc as any, MARKET, acct, yes, BigInt(Math.round(Number(amt) * 1e6)));
    return send(MARKET, marketAbi, 'placeBet', [BigInt(id), e.side, e.amount, e.proof]);
  });
  const decryptMine = (id: number) => run('Decrypt my position', async () => {
    const { userDecrypt } = await import('../lib/fhe');
    const p = await pc.readContract({ address: MARKET as Hex, abi: marketAbi, functionName: 'getPosition', args: [BigInt(id), acct as Hex] });
    if (!p[3]) { setMine((m) => ({ ...m, [id]: 'no position' })); return; }
    const [y, n, pay] = await userDecrypt(pc as any, wallet(), acct, [MARKET], [{ handle: p[0], contract: MARKET }, { handle: p[1], contract: MARKET }, { handle: p[2], contract: MARKET }]);
    setMine((m) => ({ ...m, [id]: 'YES ' + fmt(y) + ' · NO ' + fmt(n) + (p[4] ? ' · payout ' + fmt(pay) : '') }));
  });
  const decryptBal = () => run('Decrypt my balance', async () => {
    const { userDecrypt } = await import('../lib/fhe');
    const h = await pc.readContract({ address: TOKEN as Hex, abi: tokenAbi, functionName: 'confidentialBalanceOf', args: [acct as Hex] });
    const [b] = await userDecrypt(pc as any, wallet(), acct, [TOKEN], [{ handle: h, contract: TOKEN }]);
    setBal(fmt(b));
  });
  const resolve = (id: number, yes: boolean) => run('Resolve', () => send(MARKET, marketAbi, 'resolve', [BigInt(id), yes]));
  const publish = (id: number, handle: string) => run('Fetch KMS decryption + publish totals', async () => {
    const { publicDecryptWithProof } = await import('../lib/fhe');
    const r = await publicDecryptWithProof(pc as any, handle);
    return send(MARKET, marketAbi, 'publishTotals', [BigInt(id), r.checkSignaturesArgs.abiEncodedCleartexts, r.checkSignaturesArgs.decryptionProof]);
  });
  const settle = (id: number) => run('Settle from OpenFour token phase', () => send(RESOLVER, resolverAbi, 'settle', [BigInt(id)]));
  const claim = (id: number) => run('Claim (encrypted payout)', () => send(MARKET, marketAbi, 'claim', [BigInt(id)]));

  if (!DEPLOYED) return (
    <div className="card">
      <h3>Contracts not deployed yet</h3>
      <p className="mute">The contracts are written and pass 8 tests on Zama&apos;s local FHEVM stack (see the repo). The BSC testnet deployment is waiting for test BNB (gas) on the deployer address <span className="mono">0xd3BaFf6C3a72de88b3Df5B42713C294A00132DB6</span>. Use the simulator tab meanwhile.</p>
    </div>
  );

  const now = BigInt(Math.floor(Date.now() / 1000));
  return (
    <>
      <div className="card">
        <div className="row small mute">Market <a className="mono" href={EXPLORER + '/address/' + MARKET} target="_blank">{MARKET}</a> · token cUSDm <a className="mono" href={EXPLORER + '/address/' + TOKEN} target="_blank">{TOKEN}</a></div>
        <div className="row">
          {!acct ? <button className="b" onClick={connect}>Connect wallet (BSC testnet)</button> : <span className="pill">{short(acct)}</span>}
          <button className="b g" disabled={!acct || busy} onClick={faucet}>1. Get 1,000 cUSDm</button>
          <button className="b g" disabled={!acct || busy} onClick={operator}>2. Allow market</button>
          <button className="b g" disabled={!acct || busy} onClick={decryptBal}>🔓 Decrypt my balance</button>
          {bal && <b>{bal} cUSDm</b>}
          <span className="mute small">stake</span><input className="in" value={amt} onChange={(e) => setAmt(e.target.value)} />
        </div>
        {msg && <div className="small mono">{msg}</div>}
      </div>
      {markets.map((m) => (
        <div className="card" key={m.id} style={{ marginTop: 12 }}>
          <div className="row"><span className="pill">#{m.id}</span><span className="pill">{m.category}</span><span className="pill">{STATUS[m.status]}</span><span className="pill">{m.betCount} bets</span>
            <span className="small mute">closes {new Date(Number(m.closeTime) * 1000).toLocaleString()}</span></div>
          <b>{m.question}</b>
          <div className="row small"><span className="mute">YES pool</span> {m.status === 2 ? <b className="yes">{fmt(m.clearYes)}</b> : <span className="mono enc">🔒 {m.pools[0].slice(0, 26)}…</span>}
            <span className="mute">NO pool</span> {m.status === 2 ? <b className="no">{fmt(m.clearNo)}</b> : <span className="mono enc">🔒 {m.pools[1].slice(0, 26)}…</span>}
            {m.status >= 2 && <span>outcome <b>{m.outcomeYes ? 'YES' : 'NO'}</b></span>}</div>
          <div className="row">
            {m.status === 0 && m.closeTime > now && <><button className="side yes" disabled={!acct || busy} onClick={() => bet(m.id, true)}>Bet YES (encrypted)</button><button className="side no" disabled={!acct || busy} onClick={() => bet(m.id, false)}>Bet NO (encrypted)</button></>}
            <button className="b g" disabled={!acct || busy} onClick={() => decryptMine(m.id)}>🔓 My position</button>
            {mine[m.id] && <span className="small">{mine[m.id]}</span>}
            {m.status === 0 && m.closeTime <= now && acct.toLowerCase() === m.resolver.toLowerCase() && <><button className="b g" onClick={() => resolve(m.id, true)}>Resolve YES</button><button className="b g" onClick={() => resolve(m.id, false)}>Resolve NO</button></>}
            {m.status === 0 && m.closeTime <= now && RESOLVER && m.resolver.toLowerCase() === RESOLVER.toLowerCase() && <button className="b g" disabled={!acct || busy} onClick={() => settle(m.id)}>Settle (reads OpenFour phase)</button>}
            {m.status === 1 && <button className="b g" disabled={!acct || busy} onClick={() => publish(m.id, m.pools[2])}>Publish decrypted totals</button>}
            {(m.status === 2 || m.status === 3) && <button className="b" disabled={!acct || busy} onClick={() => claim(m.id)}>Claim</button>}
          </div>
        </div>
      ))}
    </>
  );
}

/* -------------------------------------------------- threat model */
function Threat() {
  const rows: [string, string, string][] = [
    ['Your side (YES/NO)', 'Encrypted (ebool), never decrypted for anyone else', 'You (user decryption with your wallet signature)'],
    ['Your stake', 'Encrypted (euint64)', 'You'],
    ['Running YES / NO pools', 'Encrypted while open', 'Nobody. Only the contract computes on them'],
    ['Final YES / NO totals', 'Decrypted once, at resolution', 'Public (KMS threshold decryption, proof checked on-chain)'],
    ['Your payout', 'Encrypted (computed homomorphically)', 'You'],
    ['Your cUSDm balance', 'Encrypted', 'You'],
    ['That an address bet / claimed, and when', 'PUBLIC (transactions are visible)', 'Everyone'],
    ['Number of bets per market', 'Public counter', 'Everyone'],
  ];
  return (
    <div className="card">
      <h3>What is encrypted, who can decrypt, what still leaks</h3>
      <table className="t"><thead><tr><th>Data</th><th>State</th><th>Who can read it</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r[0]}><td>{r[0]}</td><td>{r[1]}</td><td>{r[2]}</td></tr>)}</tbody></table>
      <h3 style={{ marginTop: 16 }}>Design choices that close leaks</h3>
      <ul className="mute">
        <li>A bet larger than your balance does not revert. It stakes an encrypted 0, so reverts can&apos;t be used to probe balances.</li>
        <li>Losers claim too, receiving an encrypted 0 through the same function and event, so claims don&apos;t reveal who won.</li>
        <li>Side and amount share one input proof bound to (contract, user), so ciphertexts can&apos;t be replayed by others.</li>
        <li>The final totals are packed into one euint128 and decrypted together, and anyone can relay the KMS proof. The resolver can&apos;t fake the totals.</li>
        <li>If the resolver disappears, anyone can void the market after a 3-day grace period, and everyone is refunded.</li>
      </ul>
      <h3>Trust assumptions and limits</h3>
      <ul className="mute">
        <li>Zama KMS threshold network and coprocessors (honest-majority). The resolver is a trusted oracle in this MVP. Next step: UMA- or Chainlink-style oracle.</li>
        <li>Timing and amount correlation: if you bet in an otherwise empty market and the final totals are revealed, your stake can be inferred. Mitigation: minimum participant count, batching, and a planned dummy-bet relayer.</li>
        <li>Your encrypted balance change in cUSDm hides the amount, but the transfer event shows that you interacted.</li>
        <li>cUSDm is a test token. On mainnet the market plugs into Zama&apos;s confidential stablecoin wrappers (cUSDT/cUSDC, ERC-7984 interface).</li>
      </ul>
    </div>
  );
}
