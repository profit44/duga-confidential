// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

/// @dev Subset of Four.meme's published OpenFour interfaces (github.com/four-meme-community/openfour-docs,
///      contracts/interfaces/IOpenFourToken.sol and libraries/OpenFourTypes.sol, MIT). Enum order copied verbatim.
interface IOpenFourTokenPhase {
    enum Phase { Created, Trading, MigratePending, Migrated, Terminal, SoldOut }
    function tokenPhase() external view returns (Phase);
}

interface IDugaMarket {
    function createMarket(string calldata question, string calldata category, uint64 closeTime, address resolver) external returns (uint256);
    function resolve(uint256 id, bool outcomeYes) external;
}

/// @title OpenFourGraduationResolver
/// @notice Trust-minimised resolver for "will this four.meme / OpenFour token graduate (migrate liquidity)
///         before close?" markets. The outcome is read from the token's own on-chain phase, so no human
///         resolver is needed: anyone can settle after close. Bets on these markets stay FHE-encrypted.
/// @dev On BSC testnet the token is a clearly-labelled simulated OpenFour token (MockOpenFourToken), because
///      OpenFour core is deployed on BSC mainnet only. Known limitation: the phase is read at settle time,
///      so settle promptly after close (a keeper or the UI does this); graduation is one-way.
contract OpenFourGraduationResolver {
    IDugaMarket public immutable market;
    mapping(uint256 => address) public tokenOf;
    mapping(uint256 => uint64) public closeOf;

    event GraduationMarketCreated(uint256 indexed marketId, address indexed token, uint64 closeTime);
    event GraduationSettled(uint256 indexed marketId, address indexed token, bool graduated, uint8 phase);

    error UnknownMarket();
    error TooEarly();

    constructor(address market_) {
        market = IDugaMarket(market_);
    }

    function createGraduationMarket(address token, string calldata question, uint64 closeTime) external returns (uint256 id) {
        IOpenFourTokenPhase(token).tokenPhase(); // must speak the OpenFour token interface
        id = market.createMarket(question, "four.meme", closeTime, address(this));
        tokenOf[id] = token;
        closeOf[id] = closeTime;
        emit GraduationMarketCreated(id, token, closeTime);
    }

    function isGraduated(address token) public view returns (bool) {
        IOpenFourTokenPhase.Phase p = IOpenFourTokenPhase(token).tokenPhase();
        return p == IOpenFourTokenPhase.Phase.Migrated || p == IOpenFourTokenPhase.Phase.Terminal;
    }

    /// @notice Permissionless: anyone settles after close; the answer comes from the OpenFour token phase.
    function settle(uint256 id) external {
        address token = tokenOf[id];
        if (token == address(0)) revert UnknownMarket();
        if (block.timestamp < closeOf[id]) revert TooEarly();
        bool graduated = isGraduated(token);
        market.resolve(id, graduated);
        emit GraduationSettled(id, token, graduated, uint8(IOpenFourTokenPhase(token).tokenPhase()));
    }
}

/// @title MockOpenFourToken - SIMULATED OpenFour token phase for BSC testnet demos (no ERC-20 logic, no value).
contract MockOpenFourToken is IOpenFourTokenPhase {
    string public symbol;
    address public immutable simulator;
    Phase public tokenPhase;

    constructor(string memory symbol_) {
        symbol = symbol_;
        simulator = msg.sender;
        tokenPhase = Phase.Trading;
    }

    function simulatePhase(Phase p) external {
        require(msg.sender == simulator, "only simulator");
        tokenPhase = p;
    }
}
