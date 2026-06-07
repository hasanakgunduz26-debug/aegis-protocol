// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Pluggable proof-of-failure check for a coverage. Different service
/// types implement their own (uptime, response-integrity, latency...).
interface IVerifier {
    /// @return valid true iff the evidence proves the provider breached its SLA.
    function verifyClaim(uint256 coverageId, address provider, bytes calldata evidence)
        external
        view
        returns (bool valid);
}

/// @notice On-chain provider track record. Score in basis points (0..10000).
interface IReputation {
    function recordSuccess(address provider) external;
    function recordClaim(address provider) external;
    function score(address provider) external view returns (uint256);
}

/// @notice Holds USDC bonds; enforces max active coverage = bond * leverageK.
interface IBondVault {
    function bondOf(address provider) external view returns (uint256);
    function availableCoverage(address provider) external view returns (uint256);
    function lockCoverage(address provider, uint256 amount) external;
    function releaseCoverage(address provider, uint256 amount) external;
    /// @return paid the amount actually transferred (capped at the bond).
    function slash(address provider, uint256 amount, address to) external returns (uint256 paid);
}

/// @notice Coverage lifecycle. Status: 0 None, 1 Active, 2 Closed, 3 Claimed.
interface ICoverage {
    function getCoverage(uint256 coverageId)
        external
        view
        returns (address provider, address buyer, uint256 amount, uint8 status);

    /// @notice Called only by ClaimManager; frees the lock and marks Claimed.
    function consumeForClaim(uint256 coverageId)
        external
        returns (address provider, uint256 amount, address buyer);
}
