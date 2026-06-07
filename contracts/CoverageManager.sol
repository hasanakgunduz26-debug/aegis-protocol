// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable, ReentrancyGuard, IERC20, SafeTransfer} from "./Common.sol";
import {IBondVault, IReputation, ICoverage} from "./Interfaces.sol";

/// @title CoverageManager
/// @notice A buyer opens a Coverage against a bonded provider for a specific
///         job/stream: it locks the provider's bond capacity, collects the
///         premium, and on a clean finish records a success. If the provider
///         breaches, ClaimManager consumes the coverage and the bond is slashed.
///         Payment for the service itself happens on Circle's rail
///         (x402 / Nanopayments); a coverage just references it off-chain.
contract CoverageManager is ICoverage, Ownable, ReentrancyGuard {
    using SafeTransfer for IERC20;

    IERC20 public immutable usdc;
    IBondVault public bondVault;
    IReputation public reputation;
    address public treasury; // premium sink (reinsurance pool / protocol treasury)
    address public claimManager;

    uint256 public nextId = 1;

    // 0 None, 1 Active, 2 Closed (success), 3 Claimed (breach paid)
    struct Coverage {
        address provider;
        address buyer;
        uint256 amount; // coverage limit c (max payout)
        uint256 premium;
        uint64 expiry;
        uint8 status;
    }

    mapping(uint256 => Coverage) public coverages;

    error NotClaimManager();
    error NotActive();
    error NotAuthorized();
    error ZeroProvider();

    event CoverageOpened(
        uint256 indexed id, address indexed provider, address indexed buyer, uint256 amount, uint256 premium, uint64 expiry
    );
    event CoverageClosed(uint256 indexed id, address indexed provider);
    event CoverageConsumed(uint256 indexed id, address indexed provider, address indexed buyer, uint256 amount);
    event ConfigSet(address bondVault, address reputation, address treasury, address claimManager);

    constructor(address _owner, address _usdc) Ownable(_owner) {
        usdc = IERC20(_usdc);
    }

    function configure(address _bondVault, address _reputation, address _treasury, address _claimManager)
        external
        onlyOwner
    {
        bondVault = IBondVault(_bondVault);
        reputation = IReputation(_reputation);
        treasury = _treasury;
        claimManager = _claimManager;
        emit ConfigSet(_bondVault, _reputation, _treasury, _claimManager);
    }

    /// @notice Buyer opens coverage. Buyer must approve `premium` USDC to this contract.
    function openCoverage(address provider, uint256 amount, uint256 premium, uint64 duration)
        external
        nonReentrant
        returns (uint256 id)
    {
        if (provider == address(0)) revert ZeroProvider();
        bondVault.lockCoverage(provider, amount); // reverts if provider lacks capacity
        if (premium > 0) usdc.safeTransferFrom(msg.sender, treasury, premium);

        id = nextId++;
        coverages[id] = Coverage({
            provider: provider,
            buyer: msg.sender,
            amount: amount,
            premium: premium,
            expiry: uint64(block.timestamp) + duration,
            status: 1
        });
        emit CoverageOpened(id, provider, msg.sender, amount, premium, coverages[id].expiry);
    }

    /// @notice Clean finish: releases the lock and credits a success.
    ///         Callable by the buyer anytime, or by anyone after expiry.
    function closeCoverage(uint256 id) external nonReentrant {
        Coverage storage c = coverages[id];
        if (c.status != 1) revert NotActive();
        if (msg.sender != c.buyer && block.timestamp < c.expiry) revert NotAuthorized();
        c.status = 2;
        bondVault.releaseCoverage(c.provider, c.amount);
        reputation.recordSuccess(c.provider);
        emit CoverageClosed(id, c.provider);
    }

    // --- ICoverage ---

    function getCoverage(uint256 id)
        external
        view
        returns (address provider, address buyer, uint256 amount, uint8 status)
    {
        Coverage storage c = coverages[id];
        return (c.provider, c.buyer, c.amount, c.status);
    }

    function consumeForClaim(uint256 id)
        external
        returns (address provider, uint256 amount, address buyer)
    {
        if (msg.sender != claimManager) revert NotClaimManager();
        Coverage storage c = coverages[id];
        if (c.status != 1) revert NotActive();
        c.status = 3;
        bondVault.releaseCoverage(c.provider, c.amount); // free the lock; bond slashed by ClaimManager
        emit CoverageConsumed(id, c.provider, c.buyer, c.amount);
        return (c.provider, c.amount, c.buyer);
    }
}
