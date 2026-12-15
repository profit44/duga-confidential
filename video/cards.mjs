import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
const OUT = process.argv[2];
const tests = fs.readFileSync(new URL('./tests.txt', import.meta.url), 'utf8').split('\n').filter(Boolean);
const css = '*{box-sizing:border-box}body{margin:0;width:1920px;height:1080px;background:radial-gradient(1200px 700px at 80% 10%,#2a2410 0,#0b0d12 60%);color:#e8ecf4;font-family:Inter,system-ui,Arial,sans-serif;display:flex;flex-direction:column;justify-content:center;padding:110px 140px}h1{font-size:92px;margin:0 0 20px;line-height:1.05}h1 span{color:#f0b90b}h2{font-size:64px;margin:0 0 36px;line-height:1.1}p,li{font-size:38px;line-height:1.45;color:#c9cfdc}li{margin:10px 0}.k{color:#f0b90b}.e{color:#9b8cff}.y{color:#2fd38a}.n{color:#ff6b6b}.pill{display:inline-block;border:2px solid #333b50;border-radius:99px;padding:8px 24px;font-size:28px;margin-right:14px;color:#aeb6c8}.mono{font-family:ui-monospace,Menlo,monospace;font-size:27px;line-height:1.55;color:#cfe8d8}.foot{position:absolute;bottom:50px;left:140px;font-size:24px;color:#77809a}';
const foot = '<div class="foot">Duga Confidential · BNB Chain Privacy Hackathon · github.com/profit44/duga-confidential · duga-confidential.vercel.app</div>';
const C = {
  c01_title: '<div><span class="pill">BNB Smart Chain</span><span class="pill">Zama FHE</span><span class="pill">four.meme</span></div><h1 style="margin-top:40px">Duga <span>Confidential</span></h1><p style="font-size:48px">Prediction markets where your bet stays <span class="e">encrypted</span><br/>until the market resolves.</p>',
  c02_problem: '<h2>Public positions break prediction markets</h2><ul><li>Whales get <span class="k">copy-traded</span></li><li>Late bettors read the pools and <span class="k">herd</span></li><li>Bots <span class="k">front-run</span> big positions</li><li>On meme coins, a big "this token graduates" bet is <span class="k">market-moving information</span></li></ul><p>If positions are public, the market measures who is watching whom, not what people believe.</p>',
  c09_openfour: '<h2>Four.meme track: OpenFour graduation markets</h2><ul><li>"Will this four.meme token <span class="k">graduate its bonding curve</span> before close?"</li><li><span class="mono">OpenFourGraduationResolver</span> settles <span class="y">permissionlessly</span> from the token&#39;s own <span class="mono">tokenPhase()</span>, using Four.meme&#39;s published OpenFour interface</li><li>No human resolver; bets stay FHE-encrypted</li><li>Testnet: <span class="k">clearly labelled simulated</span> OpenFour token (OpenFour core is mainnet-only)</li></ul>',
  c10_tests: '<h2>Tested on Zama&#39;s local FHEVM stack</h2><div class="mono">' + tests.map((t) => t.replace(/</g, '&lt;')).join('<br/>') + '</div>',
  c11_how: '<h2>Under the hood</h2><ul><li><span class="e">ebool side + euint64 stake</span>, one ZK input proof, bound to contract + user</li><li>Pools updated with <span class="mono">FHE.select</span> / <span class="mono">FHE.add</span>, never decrypted while open</li><li>Resolution: totals packed in one <span class="e">euint128</span>, KMS threshold decryption, <span class="mono">FHE.checkSignatures</span> on-chain</li><li>Payout = stake × pool ÷ winPool on ciphertexts; losers get an encrypted 0</li><li>Confidential test stablecoin <span class="k">cUSDm</span> (ERC-7984-style), Zama BSC testnet config (chain 97)</li></ul>',
  c12_close: '<h2>Next</h2><ul><li>Plug into Zama&#39;s official confidential stablecoins (cUSDT / cUSDC)</li><li>Oracle resolution, minimum participants before reveal, relayed dummy bets</li><li>Audit → BNB Chain mainnet</li></ul><p style="margin-top:40px">Extends the author&#39;s earlier Solana project <span class="k">Duga</span>, rebuilt with new code for BNB Chain + Zama.</p><h1 style="font-size:64px;margin-top:30px">Bet on what you believe,<br/><span>not on what everyone can see.</span></h1>',
};
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1920, height: 1080 });
for (const [k, body] of Object.entries(C)) {
  await page.setContent('<html><head><style>' + css + '</style></head><body>' + body + foot + '</body></html>');
  await page.screenshot({ path: OUT + '/' + k + '.png' });
}
await browser.close();
console.log('cards ok');
