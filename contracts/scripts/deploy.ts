// Deploy cUSDm + DugaConfidentialMarket and seed demo markets.
// BSC testnet:  BSC_TESTNET_PRIVATE_KEY=... npx hardhat run scripts/deploy.ts --network bscTestnet
import { network } from 'hardhat';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(import.meta.dirname, '../../web/lib/deployments.json');
const connection = await network.connect();
const { viem } = connection;
const pc = await viem.getPublicClient();
const [deployer] = await viem.getWalletClients();
const chainId = await pc.getChainId();
console.log('network chainId', chainId, 'deployer', deployer.account.address);

const token = await viem.deployContract('ConfidentialUSDMock');
console.log('ConfidentialUSDMock', token.address);
const market = await viem.deployContract('DugaConfidentialMarket', [token.address]);
console.log('DugaConfidentialMarket', market.address);

const resolver = await viem.deployContract('OpenFourGraduationResolver', [market.address]);
console.log('OpenFourGraduationResolver', resolver.address);
const meme = await viem.deployContract('MockOpenFourToken', ['FROGBNB']);
console.log('MockOpenFourToken (simulated)', meme.address);
const now = BigInt(Math.floor(Date.now() / 1000));
const seeds: [string, string, bigint][] = [
  ['Will $GIO (four.meme, simulated data) reach 500 holders by 15 Jan 2027?', 'four.meme', 1799999999n > now ? 1799971200n : now + 86400n * 30n],
  ['Will BNB close above $1,000 on 9 Jan 2027 (00:00 UTC)? (demo market)', 'crypto', 1799452800n > now ? 1799452800n : now + 86400n * 30n],
];
const txs: Record<string, string> = {};
{
  const hash = await resolver.write.createGraduationMarket([meme.address, 'Demo: will $FROGBNB (simulated OpenFour token) graduate its bonding curve within 30 minutes?', now + 30n * 60n]);
  await pc.waitForTransactionReceipt({ hash });
  txs['createGraduationMarket'] = hash;
  console.log('graduation market created', hash);
}
for (const [q, cat, close] of seeds) {
  const hash = await market.write.createMarket([q, cat, close, deployer.account.address]);
  await pc.waitForTransactionReceipt({ hash });
  txs['createMarket:' + cat + ':' + close] = hash;
  console.log('market created', hash);
}
const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
if (chainId === 97) {
  fs.writeFileSync(OUT, JSON.stringify({ ...prev, chainId, network: 'bscTestnet', token: token.address, market: market.address, resolver: resolver.address, memeToken: meme.address, deployer: deployer.account.address, txs: { ...(prev.txs ?? {}), ...txs } }, null, 2));
  console.log('wrote', OUT);
}
