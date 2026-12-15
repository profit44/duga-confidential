// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64, euint128, externalEuint64, externalEbool, ebool} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

interface IConfidentialToken {
    function confidentialTransfer(address to, euint64 amount) external returns (euint64);
    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64);
}

/// @title DugaConfidentialMarket - parimutuel YES/NO prediction markets with FHE-encrypted positions.
/// @notice While a market is open nobody (not the operator, not validators, not other bettors) can see
///         which side anyone bet on, how much, or the running YES/NO pools. Only the bettor can decrypt
///         their own position. At resolution only the two AGGREGATE pools are publicly decrypted (KMS
///         threshold decryption, verified on-chain). Payouts are computed homomorphically and paid as
///         encrypted transfers; losers also "claim" (an encrypted 0) so claiming does not reveal winners.
/// @dev Concept extends the author's earlier Solana project Duga (github.com/profit44/duga). New code.
contract DugaConfidentialMarket is ZamaEthereumConfig {
    enum Status { Open, Resolving, Settled, Voided }

    struct Market {
        string question;
        string category; // e.g. "four.meme" (simulated meme-token outcome), "crypto"
        uint64 closeTime;
        address resolver;
        address creator;
        Status status;
        bool outcomeYes;
        uint32 betCount; // number of bet txs (public: tx existence is visible on any chain)
        euint64 yesPool;
        euint64 noPool;
        euint128 packedTotals; // (yesPool << 64) | noPool, made publicly decryptable at resolution
        uint64 clearYes;
        uint64 clearNo;
    }

    struct Position {
        euint64 yes;
        euint64 no;
        euint64 payout;
        bool exists;
        bool claimed;
    }

    uint256 public constant VOID_GRACE = 3 days;

    IConfidentialToken public immutable token;
    Market[] private _markets;
    mapping(uint256 => mapping(address => Position)) private _positions;

    event MarketCreated(uint256 indexed id, address indexed creator, address resolver, uint64 closeTime, string question, string category);
    event BetPlaced(uint256 indexed id, address indexed bettor, uint32 betIndex); // no side, no amount
    event MarketResolved(uint256 indexed id, bool outcomeYes, bytes32 packedTotalsHandle);
    event TotalsPublished(uint256 indexed id, uint64 yesPool, uint64 noPool);
    event MarketVoided(uint256 indexed id);
    event Claimed(uint256 indexed id, address indexed bettor); // same event for winners and losers

    error BadMarket();
    error MarketClosed();
    error MarketNotClosed();
    error NotResolver();
    error WrongStatus();
    error NoPosition();
    error AlreadyClaimed();
    error BadCloseTime();

    constructor(address token_) {
        token = IConfidentialToken(token_);
    }

    function marketCount() external view returns (uint256) {
        return _markets.length;
    }

    function getMarket(uint256 id)
        external
        view
        returns (
            string memory question,
            string memory category,
            uint64 closeTime,
            address resolver,
            address creator,
            Status status,
            bool outcomeYes,
            uint32 betCount,
            uint64 clearYes,
            uint64 clearNo
        )
    {
        Market storage m = _market(id);
        return (m.question, m.category, m.closeTime, m.resolver, m.creator, m.status, m.outcomeYes, m.betCount, m.clearYes, m.clearNo);
    }

    /// @notice Encrypted handles (ciphertext pointers). Useless without ACL rights; shown in the UI as proof.
    function getEncryptedPools(uint256 id) external view returns (euint64 yesPool, euint64 noPool, euint128 packedTotals) {
        Market storage m = _market(id);
        return (m.yesPool, m.noPool, m.packedTotals);
    }

    /// @notice Encrypted handles of a position; only the bettor is on the ACL to decrypt them.
    function getPosition(uint256 id, address bettor)
        external
        view
        returns (euint64 yes, euint64 no, euint64 payout, bool exists, bool claimed)
    {
        Position storage p = _positions[id][bettor];
        return (p.yes, p.no, p.payout, p.exists, p.claimed);
    }

    function createMarket(string calldata question, string calldata category, uint64 closeTime, address resolver)
        external
        returns (uint256 id)
    {
        if (closeTime <= block.timestamp) revert BadCloseTime();
        if (resolver == address(0)) resolver = msg.sender;
        id = _markets.length;
        Market storage m = _markets.push();
        m.question = question;
        m.category = category;
        m.closeTime = closeTime;
        m.resolver = resolver;
        m.creator = msg.sender;
        m.yesPool = FHE.asEuint64(0);
        m.noPool = FHE.asEuint64(0);
        FHE.allowThis(m.yesPool);
        FHE.allowThis(m.noPool);
        emit MarketCreated(id, msg.sender, resolver, closeTime, question, category);
    }

    /// @notice Place an encrypted bet. Side (true = YES) and amount are encrypted client-side
    ///         with one shared input proof. The bettor must have called token.setOperator(market, until).
    /// @dev If the bettor's encrypted balance is too low the token moves 0 and the stake becomes 0;
    ///      the tx never reverts on balance, so failed bets are indistinguishable from real ones.
    function placeBet(uint256 id, externalEbool side, externalEuint64 amount, bytes calldata inputProof) external {
        Market storage m = _market(id);
        if (m.status != Status.Open || block.timestamp >= m.closeTime) revert MarketClosed();

        ebool isYes = FHE.fromExternal(side, inputProof);
        euint64 requested = FHE.fromExternal(amount, inputProof);

        FHE.allowTransient(requested, address(token));
        euint64 staked = token.confidentialTransferFrom(msg.sender, address(this), requested);

        euint64 zero = FHE.asEuint64(0);
        euint64 toYes = FHE.select(isYes, staked, zero);
        euint64 toNo = FHE.select(isYes, zero, staked);

        m.yesPool = FHE.add(m.yesPool, toYes);
        m.noPool = FHE.add(m.noPool, toNo);
        FHE.allowThis(m.yesPool);
        FHE.allowThis(m.noPool);

        Position storage p = _positions[id][msg.sender];
        if (!p.exists) {
            p.exists = true;
            p.yes = toYes;
            p.no = toNo;
        } else {
            p.yes = FHE.add(p.yes, toYes);
            p.no = FHE.add(p.no, toNo);
        }
        FHE.allowThis(p.yes);
        FHE.allowThis(p.no);
        FHE.allow(p.yes, msg.sender);
        FHE.allow(p.no, msg.sender);

        m.betCount += 1;
        emit BetPlaced(id, msg.sender, m.betCount);
    }

    /// @notice Resolver sets the outcome after close; the packed aggregate pools become publicly decryptable.
    function resolve(uint256 id, bool outcomeYes) external {
        Market storage m = _market(id);
        if (msg.sender != m.resolver) revert NotResolver();
        if (m.status != Status.Open) revert WrongStatus();
        if (block.timestamp < m.closeTime) revert MarketNotClosed();

        m.status = Status.Resolving;
        m.outcomeYes = outcomeYes;
        euint128 packed = FHE.or(FHE.shl(FHE.asEuint128(m.yesPool), 64), FHE.asEuint128(m.noPool));
        m.packedTotals = packed;
        FHE.allowThis(packed);
        FHE.makePubliclyDecryptable(packed);
        emit MarketResolved(id, outcomeYes, FHE.toBytes32(packed));
    }

    /// @notice Anyone relays the KMS public-decryption result; signatures are verified on-chain.
    function publishTotals(uint256 id, bytes calldata abiEncodedCleartexts, bytes calldata decryptionProof) external {
        Market storage m = _market(id);
        if (m.status != Status.Resolving) revert WrongStatus();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(m.packedTotals);
        FHE.checkSignatures(handles, abiEncodedCleartexts, decryptionProof);
        uint128 packed = abi.decode(abiEncodedCleartexts, (uint128));
        m.clearYes = uint64(packed >> 64);
        m.clearNo = uint64(packed);
        m.status = Status.Settled;
        emit TotalsPublished(id, m.clearYes, m.clearNo);
    }

    /// @notice Liveness escape hatch: if the resolver never resolves, anyone can void after a grace period.
    function voidMarket(uint256 id) external {
        Market storage m = _market(id);
        if (m.status != Status.Open) revert WrongStatus();
        if (block.timestamp < uint256(m.closeTime) + VOID_GRACE && msg.sender != m.resolver) revert MarketNotClosed();
        m.status = Status.Voided;
        emit MarketVoided(id);
    }

    /// @notice Winners receive stake * totalPool / winningPool, losers an encrypted 0: same call, same event.
    function claim(uint256 id) external returns (euint64 payout) {
        Market storage m = _market(id);
        Position storage p = _positions[id][msg.sender];
        if (!p.exists) revert NoPosition();
        if (p.claimed) revert AlreadyClaimed();

        if (m.status == Status.Voided) {
            payout = FHE.add(p.yes, p.no);
        } else if (m.status == Status.Settled) {
            uint64 winTotal = m.outcomeYes ? m.clearYes : m.clearNo;
            if (winTotal == 0) {
                payout = FHE.add(p.yes, p.no); // nobody won: refund everybody
            } else {
                uint128 pool = uint128(m.clearYes) + uint128(m.clearNo);
                euint64 stake = m.outcomeYes ? p.yes : p.no;
                euint128 num = FHE.mul(FHE.asEuint128(stake), pool);
                payout = FHE.asEuint64(FHE.div(num, uint128(winTotal)));
            }
        } else {
            revert WrongStatus();
        }
        p.claimed = true;
        p.payout = payout;
        FHE.allowThis(payout);
        FHE.allow(payout, msg.sender);
        FHE.allowTransient(payout, address(token));
        token.confidentialTransfer(msg.sender, payout);
        emit Claimed(id, msg.sender);
    }

    function _market(uint256 id) private view returns (Market storage) {
        if (id >= _markets.length) revert BadMarket();
        return _markets[id];
    }
}
