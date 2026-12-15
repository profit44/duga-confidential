import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { network } from 'hardhat';
import { zeroHash, encodeAbiParameters } from 'viem';

const U = 1_000_000n; // 6 decimals

void describe('Duga Confidential', async function () {
  const connection = await network.create();
  const { fhevm, viem } = connection;
  const [owner, alice, bob, carol, dave] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();
  const testClient = await viem.getTestClient();

  async function deploy() {
    const token = await viem.deployContract('ConfidentialUSDMock');
    const market = await viem.deployContract('DugaConfidentialMarket', [token.address]);
    return { token, market };
  }

  async function fund(token: any, market: any, who: any) {
    await token.write.faucet({ account: who.account });
    await token.write.setOperator([market.address, 2n ** 47n], { account: who.account });
  }

  async function balanceOf(token: any, who: any): Promise<bigint> {
    const h = await token.read.confidentialBalanceOf([who.account.address]);
    if (h === zeroHash) return 0n;
    return fhevm.helpers.decryptUint64({ euint64: h, contractAddress: token.address, userAddress: who.account.address });
  }

  async function bet(market: any, who: any, id: bigint, yes: boolean, amount: bigint) {
    const enc = await (fhevm.client as any).encryptValues({
      values: [
        { type: 'ebool', value: yes },
        { type: 'euint64', value: amount },
      ],
      contractAddress: market.address,
      userAddress: who.account.address,
    });
    const [hSide, hAmt] = enc.encryptedValues;
    return market.write.placeBet([id, hSide, hAmt, enc.inputProof], { account: who.account });
  }

  async function createMarket(market: any, secondsOpen = 3600n) {
    const block = await publicClient.getBlock();
    const close = block.timestamp + secondsOpen;
    await market.write.createMarket(['Will $GIO graduate the four.meme bonding curve by Friday? (simulated)', 'four.meme', close, owner.account.address]);
    return (await market.read.marketCount()) - 1n;
  }

  async function closeTime(secs = 3601) {
    await testClient.increaseTime({ seconds: secs });
    await testClient.mine({ blocks: 1 });
  }

  async function settle(market: any, id: bigint, outcomeYes: boolean) {
    await market.write.resolve([id, outcomeYes]);
    const [, , packed] = await market.read.getEncryptedPools([id]);
    const res = await fhevm.helpers.decryptPublicUint128WithSignatures({ euint128: packed });
    await market.write.publishTotals([id, res.checkSignaturesArgs.abiEncodedCleartexts, res.checkSignaturesArgs.decryptionProof]);
    return res.clearValue;
  }

  async function position(market: any, id: bigint, who: any) {
    const [y, n, payout] = await market.read.getPosition([id, who.account.address]);
    const dec = async (h: any) => (h === zeroHash ? 0n : fhevm.helpers.decryptUint64({ euint64: h, contractAddress: market.address, userAddress: who.account.address }));
    return { yes: await dec(y), no: await dec(n), payout: await dec(payout) };
  }

  void it('faucet mints an encrypted balance only the holder can decrypt', async function () {
    const { token } = await deploy();
    await token.write.faucet({ account: alice.account });
    assert.equal(await balanceOf(token, alice), 1000n * U);
    const h = await token.read.confidentialBalanceOf([alice.account.address]);
    await assert.rejects(fhevm.helpers.decryptUint64({ euint64: h, contractAddress: token.address, userAddress: bob.account.address }));
    await assert.rejects(token.write.faucet({ account: alice.account }));
  });

  void it('full flow: encrypted bets, hidden pools, public aggregate reveal, private parimutuel payouts', async function () {
    const { token, market } = await deploy();
    for (const w of [alice, bob, carol]) await fund(token, market, w);
    const id = await createMarket(market);

    await bet(market, alice, id, true, 300n * U);
    await bet(market, bob, id, false, 100n * U);
    await bet(market, carol, id, true, 100n * U);

    // positions are decryptable by their owner only
    assert.deepEqual(await position(market, id, alice), { yes: 300n * U, no: 0n, payout: 0n });
    assert.deepEqual(await position(market, id, bob), { yes: 0n, no: 100n * U, payout: 0n });
    const [ay] = await market.read.getPosition([id, alice.account.address]);
    await assert.rejects(fhevm.helpers.decryptUint64({ euint64: ay, contractAddress: market.address, userAddress: bob.account.address }));

    // running pools are not publicly decryptable while open
    const [yesPool] = await market.read.getEncryptedPools([id]);
    await assert.rejects(fhevm.helpers.decryptPublicUint64({ euint64: yesPool }));

    // nothing in the chain-visible state reveals side/size
    const m = await market.read.getMarket([id]);
    assert.equal(m[7], 3); // betCount
    assert.equal(m[8], 0n);
    assert.equal(m[9], 0n);

    // cannot resolve before close
    await assert.rejects(market.write.resolve([id, true]));
    await closeTime();
    await assert.rejects(bet(market, dave, id, true, 1n));
    await assert.rejects(market.write.resolve([id, true], { account: alice.account }));

    const packed = await settle(market, id, true);
    assert.equal(packed, (400n * U << 64n) | (100n * U));
    const after = await market.read.getMarket([id]);
    assert.equal(after[5], 2); // Settled
    assert.equal(after[8], 400n * U);
    assert.equal(after[9], 100n * U);

    for (const w of [alice, bob, carol]) await market.write.claim([id], { account: w.account });
    // pool 500: alice 300/400 -> 375, carol 100/400 -> 125, bob 0
    assert.equal((await position(market, id, alice)).payout, 375n * U);
    assert.equal((await position(market, id, carol)).payout, 125n * U);
    assert.equal((await position(market, id, bob)).payout, 0n);
    assert.equal(await balanceOf(token, alice), 1075n * U);
    assert.equal(await balanceOf(token, bob), 900n * U);
    assert.equal(await balanceOf(token, carol), 1025n * U);
    // conservation: 3000 cUSDm in, 3000 out (market keeps 0 here because payouts divide exactly)

    await assert.rejects(market.write.claim([id], { account: alice.account }));
    await assert.rejects(market.write.claim([id], { account: dave.account }));
  });

  void it('an over-balance bet silently stakes 0 instead of reverting (no balance leak)', async function () {
    const { token, market } = await deploy();
    await fund(token, market, alice);
    const id = await createMarket(market);
    await bet(market, alice, id, true, 5000n * U); // more than the 1000 faucet
    assert.deepEqual(await position(market, id, alice), { yes: 0n, no: 0n, payout: 0n });
    assert.equal(await balanceOf(token, alice), 1000n * U);
  });

  void it('bets without operator approval stake nothing (operator check reverts)', async function () {
    const { token, market } = await deploy();
    await token.write.faucet({ account: alice.account });
    const id = await createMarket(market);
    await assert.rejects(bet(market, alice, id, true, 10n * U));
  });

  void it('rejects forged decryption results', async function () {
    const { token, market } = await deploy();
    await fund(token, market, alice);
    const id = await createMarket(market);
    await bet(market, alice, id, true, 10n * U);
    await closeTime();
    await market.write.resolve([id, false]);
    const [, , packed] = await market.read.getEncryptedPools([id]);
    const res = await fhevm.helpers.decryptPublicUint128WithSignatures({ euint128: packed });
    const forged = encodeAbiParameters([{ type: 'uint128' }], [(0n << 64n) | (10n * U)]);
    await assert.rejects(market.write.publishTotals([id, forged, res.checkSignaturesArgs.decryptionProof]));
    await market.write.publishTotals([id, res.checkSignaturesArgs.abiEncodedCleartexts, res.checkSignaturesArgs.decryptionProof]);
  });

  void it('if nobody backed the winning side, everybody is refunded', async function () {
    const { token, market } = await deploy();
    await fund(token, market, alice);
    await fund(token, market, bob);
    const id = await createMarket(market);
    await bet(market, alice, id, false, 40n * U);
    await bet(market, bob, id, false, 60n * U);
    await closeTime();
    await settle(market, id, true);
    await market.write.claim([id], { account: alice.account });
    await market.write.claim([id], { account: bob.account });
    assert.equal(await balanceOf(token, alice), 1000n * U);
    assert.equal(await balanceOf(token, bob), 1000n * U);
  });

  void it('void after grace period refunds stakes; multiple bets accumulate per side', async function () {
    const { token, market } = await deploy();
    await fund(token, market, alice);
    const id = await createMarket(market);
    await bet(market, alice, id, true, 10n * U);
    await bet(market, alice, id, false, 15n * U);
    await bet(market, alice, id, true, 5n * U);
    assert.deepEqual(await position(market, id, alice), { yes: 15n * U, no: 15n * U, payout: 0n });
    await closeTime();
    await assert.rejects(market.write.voidMarket([id], { account: bob.account }));
    await closeTime(3 * 24 * 3600);
    await market.write.voidMarket([id], { account: bob.account });
    await market.write.claim([id], { account: alice.account });
    assert.equal(await balanceOf(token, alice), 1000n * U);
  });

  void it('bet events carry no side or amount', async function () {
    const { token, market } = await deploy();
    await fund(token, market, alice);
    const id = await createMarket(market);
    const hash = await bet(market, alice, id, true, 7n * U);
    const receipt = await publicClient.getTransactionReceipt({ hash });
    const logs = receipt.logs.filter((l) => l.address.toLowerCase() === market.address.toLowerCase());
    assert.equal(logs.length, 1);
    // topics: sig, id, bettor; data: betIndex only (32 bytes)
    assert.equal(logs[0].topics.length, 3);
    assert.equal((logs[0].data.length - 2) / 2, 32);
  });
});
