// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "./Common.sol";
import {IVerifier} from "./Interfaces.sol";

/// @title AttesterVerifier
/// @notice MVP verifier: a single designated off-chain attester monitors SLAs
///         (uptime, response-integrity) and signs a breach attestation. The
///         ClaimManager's challenge window lets an arbiter veto a bad verdict.
///         v2: multiple attesters with staking/slashing + EAS attestations.
contract AttesterVerifier is IVerifier, Ownable {
    address public attester;

    event AttesterSet(address indexed attester);

    constructor(address _owner, address _attester) Ownable(_owner) {
        attester = _attester;
        emit AttesterSet(_attester);
    }

    function setAttester(address a) external onlyOwner {
        attester = a;
        emit AttesterSet(a);
    }

    /// @dev evidence = abi.encode(bool breach, uint256 nonce, bytes signature).
    ///      The attester signs the EIP-191 digest of
    ///      keccak256(coverageId, provider, breach, nonce, this, chainid).
    function verifyClaim(uint256 coverageId, address provider, bytes calldata evidence)
        external
        view
        returns (bool valid)
    {
        (bool breach, uint256 nonce, bytes memory sig) = abi.decode(evidence, (bool, uint256, bytes));
        if (!breach) return false;

        bytes32 inner =
            keccak256(abi.encodePacked(coverageId, provider, breach, nonce, address(this), block.chainid));
        bytes32 digest = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", inner));
        return _recover(digest, sig) == attester;
    }

    function _recover(bytes32 hash, bytes memory sig) internal pure returns (address) {
        if (sig.length != 65) return address(0);
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := mload(add(sig, 0x20))
            s := mload(add(sig, 0x40))
            v := byte(0, mload(add(sig, 0x60)))
        }
        if (v < 27) v += 27;
        if (v != 27 && v != 28) return address(0);
        return ecrecover(hash, v, r, s);
    }
}
