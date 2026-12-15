import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';

void describe('OpenFourGraduationResolver (four.meme track)', async function () {
  const { fhevm, viem } = await network.create();
  const [owner, alice, bob] = await viem.getWalletClients();
  const pc = await viem.getPublicClient();
  const tc = await viem.getTestClient();
  const U = 1_000_000n;

  async function setup() {
    const token = await viem.deployContract('ConfidentialUSDMock');
    const market = await viem.deployContract('DugaConfidentialMarket', [token.address]);
    const resolver = await viem.deployContract('OpenFourGraduationResolver', [market.address]);
    const meme = await viem.deployContract('MockOpenFourToken', ['FROGBNB']);
    for (const w of [alice, bob]) {
      await token.write.faucet({ account: w.account });
      await token.write.setOperator([market.address, 2n ** 47n], { account: w.account });
    }
    const close = (await pc.getBlock()).timestamp + 600n;
    await resolver.write.createGraduationMarket([meme.address, 'Will $FROGBNB graduate? (simulated)', close]);
    return { token, market, resolver, meme };
  }
  async function bet(market: any, who: any, yes: boolean, amount: bigint) {
    const enc = await (fhevm.client as any).encryptValues({ values: [{ type: 'ebool', value: yes }, { type: 'euint64', value: amount }], contractAddress: market.address, userAddress: who.account.address });
    await market.write.placeBet([0n, enc.encryptedValues[0], enc.encryptedValues[1], enc.inputProof], { account: who.account });
  }

  void it('settles YES from the OpenFour token phase, permissionlessly, only after close', async function () {
    const { market, resolver, meme } = await setup();
    await bet(market, alice, true, 100n * U);
    await bet(market, bob, false, 50n * U);
    await assert.rejects(resolver.write.settle([0n], { account: bob.account }));
    await meme.write.simulatePhase([3]); // Migrated
    await tc.increaseTime({ seconds: 601 }); await tc.mine({ blocks: 1 });
    await assert.rejects(market.write.resolve([0n, false])); // creator is not the resolver: the adapter is
    await resolver.write.settle([0n], { account: bob.account });
    const m = await market.read.getMarket([0n]);
    assert.equal(m[5], 1); // Resolving
    assert.equal(m[6], true);
  });

  void it('settles NO when the token is still trading at close', async function () {
    const { market, resolver } = await setup();
    await tc.increaseTime({ seconds: 601 }); await tc.mine({ blocks: 1 });
    await resolver.write.settle([0n]);
    const m = await market.read.getMarket([0n]);
    assert.equal(m[6], false);
  });
});
