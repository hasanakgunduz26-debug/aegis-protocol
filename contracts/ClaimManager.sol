// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable, ReentrancyGuard} from "./Common.sol";
import {IVerifier, IBondVault, IReputation, ICoverage} from "./Interfaces.sol";

/// @title ClaimManager
/// @notice Optimistic claim flow. A buyer files a claim with attester-signed
///         evidence; if it verifies, the claim is Pending for `challengeWindow`
///         seconds during which an arbiter can reject a bad verdict. After the
///         window, anyone can finalize: the coverage is consumed, the bond is
///         slashed to pay the buyer, and the provider's reputation is dinged.
contract ClaimManager is Ownable, ReentrancyGuard {
    IVerifier public verifier;
    IBondVault public bondVault;
    IReputation public reputation;
    ICoverage public coverage;
    address public arbiter; // can veto a Pending claim within the window

    uint256 public challengeWindow; // seconds (0 = instant finalize allowed)
    uint256 public nextClaimId = 1;

    // 0 None, 1 Pending, 2 Paid, 3 Rejected
    struct Claim {
        uint256 coverageId;
        address claimant;
        uint64 filedAt;
        uint8 status;
    }

    mapping(uint256 => Claim) public claims;

    error NotBuyer();
    error NotArbiter();
    error CoverageNotActive();
    error InvalidEvidence();
    error NotPending();
    error WindowOpen();
    error WindowClosed();

    event ClaimFiled(uint256 indexed claimId, uint256 indexed coverageId, address indexed claimant, address provider);
    event ClaimPaid(uint256 indexed claimId, uint256 indexed coverageId, address provider, address to, uint256 paid);
    event ClaimRejected(uint256 indexed claimId, uint256 indexed coverageId);
    event ConfigSet(address verifier, address bondVault, address reputation, address coverage, address arbiter);
    event ChallengeWindowSet(uint256 challengeWindow);

    constructor(address _owner, uint256 _challengeWindow) Ownable(_owner) {
        challengeWindow = _challengeWindow;
        arbiter = _owner;
    }

    function configure(address _verifier, address _bondVault, address _reputation, address _coverage, address _arbiter)
        external
        onlyOwner
    {
        verifier = IVerifier(_verifier);
        bondVault = IBondVault(_bondVault);
        reputation = IReputation(_reputation);
        coverage = ICoverage(_coverage);
        arbiter = _arbiter;
        emit ConfigSet(_verifier, _bondVault, _reputation, _coverage, _arbiter);
    }

    function setChallengeWindow(uint256 w) external onlyOwner {
        challengeWindow = w;
        emit ChallengeWindowSet(w);
    }

    /// @notice Buyer files a breach claim. `evidence` is verifier-specific
    ///         (for AttesterVerifier: abi.encode(breach, nonce, signature)).
    function fileClaim(uint256 coverageId, bytes calldata evidence) external nonReentrant returns (uint256 id) {
        (address provider, address buyer,, uint8 status) = coverage.getCoverage(coverageId);
        if (status != 1) revert CoverageNotActive(); // must be Active
        if (msg.sender != buyer) revert NotBuyer();
        if (!verifier.verifyClaim(coverageId, provider, evidence)) revert InvalidEvidence();

        id = nextClaimId++;
        claims[id] = Claim({coverageId: coverageId, claimant: buyer, filedAt: uint64(block.timestamp), status: 1});
        emit ClaimFiled(id, coverageId, buyer, provider);
    }

    /// @notice After the challenge window, execute the payout from the bond.
    function finalizeClaim(uint256 id) external nonReentrant {
        Claim storage cl = claims[id];
        if (cl.status != 1) revert NotPending();
        if (block.timestamp < cl.filedAt + challengeWindow) revert WindowOpen();

        cl.status = 2;
        (address provider, uint256 amount, address buyer) = coverage.consumeForClaim(cl.coverageId);
        uint256 paid = bondVault.slash(provider, amount, buyer);
        reputation.recordClaim(provider);
        emit ClaimPaid(id, cl.coverageId, provider, buyer, paid);
    }

    /// @notice Arbiter vetoes a fraudulent/incorrect claim while the window is open.
    ///         The coverage stays Active (provider not slashed).
    function rejectClaim(uint256 id) external {
        if (msg.sender != arbiter) revert NotArbiter();
        Claim storage cl = claims[id];
        if (cl.status != 1) revert NotPending();
        if (block.timestamp >= cl.filedAt + challengeWindow) revert WindowClosed();
        cl.status = 3;
        emit ClaimRejected(id, cl.coverageId);
    }
}
