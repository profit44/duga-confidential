// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {FHE, euint64, externalEuint64, ebool} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title ConfidentialUSDMock (cUSDm) - TEST ASSET, no value.
/// @notice Minimal ERC-7984-style confidential token used as the betting asset on BSC testnet.
///         Balances and transfer amounts are FHE-encrypted (euint64). Only the holder (and contracts
///         the holder authorised for a single tx) can decrypt a balance.
/// @dev    Mirrors the ERC-7984 surface (confidentialBalanceOf / confidentialTransfer / setOperator /
///         confidentialTransferFrom) so the market can switch to Zama's official cUSDT/cUSDC wrappers
///         on mainnet. The faucet is public and rate-limited; it is a SIMULATED stablecoin.
contract ConfidentialUSDMock is ZamaEthereumConfig {
    string public constant name = "Confidential USD Mock";
    string public constant symbol = "cUSDm";
    uint8 public constant decimals = 6;

    uint64 public constant FAUCET_AMOUNT = 1_000 * 1e6;
    uint256 public constant FAUCET_COOLDOWN = 1 hours;

    mapping(address => euint64) private _balances;
    mapping(address => mapping(address => uint48)) private _operators;
    mapping(address => uint256) public lastFaucet;

    event ConfidentialTransfer(address indexed from, address indexed to, euint64 indexed amount);
    event OperatorSet(address indexed holder, address indexed operator, uint48 until);
    event FaucetClaimed(address indexed to, uint64 amount);

    error FaucetCooldown();
    error NotOperator(address holder, address spender);
    error UnauthorizedHandle();
    error ZeroAddress();

    /// @notice Public test faucet (the minted amount is public by design: it is a faucet).
    function faucet() external {
        if (lastFaucet[msg.sender] != 0 && block.timestamp < lastFaucet[msg.sender] + FAUCET_COOLDOWN) revert FaucetCooldown();
        lastFaucet[msg.sender] = block.timestamp;
        euint64 bal = FHE.add(_balances[msg.sender], FHE.asEuint64(FAUCET_AMOUNT));
        _balances[msg.sender] = bal;
        FHE.allowThis(bal);
        FHE.allow(bal, msg.sender);
        emit FaucetClaimed(msg.sender, FAUCET_AMOUNT);
    }

    function confidentialBalanceOf(address account) external view returns (euint64) {
        return _balances[account];
    }

    function setOperator(address operator, uint48 until) external {
        _operators[msg.sender][operator] = until;
        emit OperatorSet(msg.sender, operator, until);
    }

    function isOperator(address holder, address spender) public view returns (bool) {
        return holder == spender || block.timestamp <= _operators[holder][spender];
    }

    /// @notice Transfer an amount encrypted client-side.
    function confidentialTransfer(address to, externalEuint64 encryptedAmount, bytes calldata inputProof)
        external
        returns (euint64)
    {
        return _transfer(msg.sender, to, FHE.fromExternal(encryptedAmount, inputProof));
    }

    /// @notice Transfer an amount the caller already holds ACL rights on (used by contracts).
    function confidentialTransfer(address to, euint64 amount) external returns (euint64) {
        if (!FHE.isSenderAllowed(amount)) revert UnauthorizedHandle();
        return _transfer(msg.sender, to, amount);
    }

    function confidentialTransferFrom(address from, address to, euint64 amount) external returns (euint64) {
        if (!FHE.isSenderAllowed(amount)) revert UnauthorizedHandle();
        if (!isOperator(from, msg.sender)) revert NotOperator(from, msg.sender);
        return _transfer(from, to, amount);
    }

    /// @dev Never reverts on insufficient balance (that would leak it): transfers 0 instead.
    function _transfer(address from, address to, euint64 amount) internal returns (euint64 transferred) {
        if (to == address(0)) revert ZeroAddress();
        euint64 fromBal = _balances[from];
        if (!FHE.isInitialized(fromBal)) fromBal = FHE.asEuint64(0);
        ebool ok = FHE.le(amount, fromBal);
        transferred = FHE.select(ok, amount, FHE.asEuint64(0));

        euint64 newFrom = FHE.sub(fromBal, transferred);
        euint64 newTo = FHE.add(_balances[to], transferred);
        _balances[from] = newFrom;
        _balances[to] = newTo;

        FHE.allowThis(newFrom);
        FHE.allow(newFrom, from);
        FHE.allowThis(newTo);
        FHE.allow(newTo, to);
        FHE.allowThis(transferred);
        FHE.allow(transferred, from);
        FHE.allow(transferred, to);
        FHE.allowTransient(transferred, msg.sender);
        emit ConfidentialTransfer(from, to, transferred);
    }
}
