// End-to-end on BSC testnet against the deployed contracts, with real Zama relayer/KMS.
// BSC_TESTNET_PRIVATE_KEY=... npx hardhat run scripts/e2e-testnet.ts --network bscTestnet
import { network } from 'hardhat';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(import.meta.dirname, '../../web/lib/deployments.json');
const d = JSON.parse(fs.readFileSync(OUT, 'utf8'));
const { viem, fhevm } = await network.connect();
const pc = await viem.getPublicClient();
const [me] = await viem.getWalletClients();
const token = await viem.getContractAt('ConfidentialUSDMock', d.token);
const market = await viem.getContractAt('DugaConfidentialMarket', d.market);
const txs: Record<string, string> = {};
const wait = async (label: string, hash: any) => { await pc.waitForTransactionReceipt({ hash }); txs[label] = hash; console.log(label, hash); };

await wait('faucet', await token.write.faucet());
await wait('setOperator', await token.write.setOperator([market.address, BigInt(Math.floor(Date.now() / 1000) + 90 * 86400)]));
const id = 0n;
const enc = await (fhevm.client as any).encryptValues({ values: [{ type: 'ebool', value: true }, { type: 'euint64', value: 25_000_000n }], contractAddress: market.address, userAddress: me.account.address });
await wait('placeBet', await market.write.placeBet([id, enc.encryptedValues[0], enc.encryptedValues[1], enc.inputProof]));
const pos = await market.read.getPosition([id, me.account.address]);
const myYes = await fhevm.helpers.decryptUint64({ euint64: pos[0], contractAddress: market.address, userAddress: me.account.address });
console.log('user-decrypted my YES stake:', myYes);

const m = await market.read.getMarket([id]);
const close = Number(m[2]);
while (Math.floor(Date.now() / 1000) <= close + 5) { console.log('waiting for close…', close - Math.floor(Date.now() / 1000), 's'); await new Promise((r) => setTimeout(r, 30000)); }
const resolver = await viem.getContractAt('OpenFourGraduationResolver', d.resolver);
const meme = await viem.getContractAt('MockOpenFourToken', d.memeToken);
await wait('simulatePhase(Migrated)', await meme.write.simulatePhase([3]));
await wait('resolver.settle', await resolver.write.settle([id]));
const pools = await market.read.getEncryptedPools([id]);
let res: any;
for (let i = 0; i < 20; i++) { try { res = await fhevm.helpers.decryptPublicUint128WithSignatures({ euint128: pools[2] }); break; } catch (e) { console.log('KMS not ready, retry', i); await new Promise((r) => setTimeout(r, 15000)); } }
await wait('publishTotals', await market.write.publishTotals([id, res.checkSignaturesArgs.abiEncodedCleartexts, res.checkSignaturesArgs.decryptionProof]));
await wait('claim', await market.write.claim([id]));
const pos2 = await market.read.getPosition([id, me.account.address]);
const payout = await fhevm.helpers.decryptUint64({ euint64: pos2[2], contractAddress: market.address, userAddress: me.account.address });
console.log('user-decrypted payout:', payout);
d.txs = { ...(d.txs ?? {}), ...Object.fromEntries(Object.entries(txs).map(([k, v]) => ['e2e:' + k, v])) };
d.e2e = { myYes: String(myYes), payout: String(payout), at: new Date().toISOString() };
fs.writeFileSync(OUT, JSON.stringify(d, null, 2));
