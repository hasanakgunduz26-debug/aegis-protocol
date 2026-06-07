// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable, ReentrancyGuard, IERC20, SafeTransfer} from "./Common.sol";
import {IBondVault} from "./Interfaces.sol";

/// @title BondVault
/// @notice Providers post USDC as a performance bond. Active coverage is capped
///         at bond * leverageK. CoverageManager locks/releases coverage;
///         ClaimManager slashes the bond to pay valid claims. Withdrawals of
///         free (uncommitted) bond require a cooldown so a provider can't pull
///         collateral out from under an open coverage.
contract BondVault is IBondVault, Ownable, ReentrancyGuard {
    using SafeTransfer for IERC20;

    IERC20 public immutable usdc;

    uint256 public leverageK; // maxCoverage = bond * leverageK
    uint256 public withdrawCooldown; // seconds

    address public coverageManager;
    address public claimManager;

    struct Provider {
        uint256 bond; // total USDC posted
        uint256 locked; // sum of active coverage amounts (coverage units)
        uint256 pendingWithdraw; // requested withdrawal amount
        uint256 withdrawReadyAt; // timestamp the withdrawal becomes executable
    }

    mapping(address => Provider) public providers;

    error NotCoverageManager();
    error NotClaimManager();
    error InsufficientAvailable();
    error CooldownActive();
    error NothingRequested();

    event Deposited(address indexed provider, uint256 amount, uint256 bond);
    event WithdrawRequested(address indexed provider, uint256 amount, uint256 readyAt);
    event Withdrawn(address indexed provider, uint256 amount, uint256 bond);
    event CoverageLocked(address indexed provider, uint256 amount, uint256 locked);
    event CoverageReleased(address indexed provider, uint256 amount, uint256 locked);
    event Slashed(address indexed provider, uint256 amount, address indexed to);
    event ParamsSet(uint256 leverageK, uint256 withdrawCooldown);
    event ManagersSet(address coverageManager, address claimManager);

    constructor(address _owner, address _usdc, uint256 _leverageK, uint256 _withdrawCooldown) Ownable(_owner) {
        usdc = IERC20(_usdc);
        leverageK = _leverageK;
        withdrawCooldown = _withdrawCooldown;
    }

    modifier onlyCoverageManager() {
        if (msg.sender != coverageManager) revert NotCoverageManager();
        _;
    }

    modifier onlyClaimManager() {
        if (msg.sender != claimManager) revert NotClaimManager();
        _;
    }

    // --- admin ---

    function setManagers(address _coverageManager, address _claimManager) external onlyOwner {
        coverageManager = _coverageManager;
        claimManager = _claimManager;
        emit ManagersSet(_coverageManager, _claimManager);
    }

    function setParams(uint256 _leverageK, uint256 _withdrawCooldown) external onlyOwner {
        leverageK = _leverageK;
        withdrawCooldown = _withdrawCooldown;
        emit ParamsSet(_leverageK, _withdrawCooldown);
    }

    // --- views ---

    function bondOf(address provider) external view returns (uint256) {
        return providers[provider].bond;
    }

    function maxCoverage(address provider) public view returns (uint256) {
        return providers[provider].bond * leverageK;
    }

    function availableCoverage(address provider) public view returns (uint256) {
        uint256 mx = maxCoverage(provider);
        uint256 locked = providers[provider].locked;
        return mx > locked ? mx - locked : 0;
    }

    /// @dev Bond not needed to back current coverage (= bond - ceil(locked / leverageK)).
    function freeBond(address provider) public view returns (uint256) {
        Provider storage p = providers[provider];
        if (leverageK == 0) return 0;
        uint256 needed = (p.locked + leverageK - 1) / leverageK; // ceil
        return p.bond > needed ? p.bond - needed : 0;
    }

    // --- provider actions ---

    function deposit(uint256 amount) external nonReentrant {
        usdc.safeTransferFrom(msg.sender, address(this), amount);
        providers[msg.sender].bond += amount;
        emit Deposited(msg.sender, amount, providers[msg.sender].bond);
    }

    function requestWithdraw(uint256 amount) external {
        if (amount > freeBond(msg.sender)) revert InsufficientAvailable();
        Provider storage p = providers[msg.sender];
        p.pendingWithdraw = amount;
        p.withdrawReadyAt = block.timestamp + withdrawCooldown;
        emit WithdrawRequested(msg.sender, amount, p.withdrawReadyAt);
    }

    function executeWithdraw() external nonReentrant {
        Provider storage p = providers[msg.sender];
        uint256 amount = p.pendingWithdraw;
        if (amount == 0) revert NothingRequested();
        if (block.timestamp < p.withdrawReadyAt) revert CooldownActive();
        if (amount > freeBond(msg.sender)) revert InsufficientAvailable(); // re-check post-cooldown
        p.pendingWithdraw = 0;
        p.bond -= amount;
        usdc.safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount, p.bond);
    }

    // --- coverage hooks (CoverageManager) ---

    function lockCoverage(address provider, uint256 amount) external onlyCoverageManager {
        if (availableCoverage(provider) < amount) revert InsufficientAvailable();
        providers[provider].locked += amount;
        emit CoverageLocked(provider, amount, providers[provider].locked);
    }

    function releaseCoverage(address provider, uint256 amount) external onlyCoverageManager {
        Provider storage p = providers[provider];
        uint256 amt = amount > p.locked ? p.locked : amount;
        p.locked -= amt;
        emit CoverageReleased(provider, amt, p.locked);
    }

    // --- claim payout (ClaimManager) ---

    function slash(address provider, uint256 amount, address to)
        external
        onlyClaimManager
        nonReentrant
        returns (uint256 paid)
    {
        Provider storage p = providers[provider];
        paid = amount > p.bond ? p.bond : amount;
        if (paid > 0) {
            p.bond -= paid;
            usdc.safeTransfer(to, paid);
        }
        emit Slashed(provider, paid, to);
    }
}
