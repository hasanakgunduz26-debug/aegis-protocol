// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "./Common.sol";
import {IReputation} from "./Interfaces.sol";

/// @title ReputationRegistry
/// @notice Provider track record. score = successes / (successes + claimWeight*claims),
///         in basis points. Fresh providers get NEUTRAL. ERC-8004-readable later.
contract ReputationRegistry is IReputation, Ownable {
    uint256 public constant NEUTRAL = 5000; // bps for a provider with no history

    uint256 public claimWeight = 5; // a paid claim weighs 5x a success

    mapping(address => uint256) public successes;
    mapping(address => uint256) public claims;
    mapping(address => bool) public isWriter; // CoverageManager + ClaimManager

    error NotWriter();

    event WriterSet(address indexed who, bool allowed);
    event SuccessRecorded(address indexed provider, uint256 total);
    event ClaimRecorded(address indexed provider, uint256 total);
    event ClaimWeightSet(uint256 weight);

    constructor(address _owner) Ownable(_owner) {}

    modifier onlyWriter() {
        if (!isWriter[msg.sender]) revert NotWriter();
        _;
    }

    function setWriter(address who, bool allowed) external onlyOwner {
        isWriter[who] = allowed;
        emit WriterSet(who, allowed);
    }

    function setClaimWeight(uint256 weight) external onlyOwner {
        claimWeight = weight;
        emit ClaimWeightSet(weight);
    }

    function recordSuccess(address provider) external onlyWriter {
        unchecked {
            successes[provider] += 1;
        }
        emit SuccessRecorded(provider, successes[provider]);
    }

    function recordClaim(address provider) external onlyWriter {
        unchecked {
            claims[provider] += 1;
        }
        emit ClaimRecorded(provider, claims[provider]);
    }

    function score(address provider) external view returns (uint256) {
        uint256 s = successes[provider];
        uint256 c = claims[provider];
        if (s == 0 && c == 0) return NEUTRAL;
        uint256 denom = s + claimWeight * c;
        if (denom == 0) return NEUTRAL;
        return (s * 10000) / denom;
    }
}
