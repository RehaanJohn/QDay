// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title PQConsent
/// @notice Consent registry that binds an off-chain classical signature to an
///         on-chain transaction from the signer.
/// @dev On QoreChain an EVM transaction is only accepted from an account that has
///      a registered ML-DSA-87 key AND an open authorisation window, and that window
///      can only be opened by a PQ-cosigned transaction. So `registerConsent` can only
///      be called by someone who holds the signer's post-quantum key. An attacker
///      holding only the classical secp256k1 key can still produce valid ECDSA
///      signatures, but cannot register consent for them.
abstract contract PQConsent {
    /// signer => digest => registered
    mapping(address => mapping(bytes32 => bool)) private _consent;

    event ConsentRegistered(address indexed signer, bytes32 indexed digest);
    event ConsentRevoked(address indexed signer, bytes32 indexed digest);
    event ConsentConsumed(address indexed signer, bytes32 indexed digest);

    error NoPQConsent(address signer, bytes32 digest);

    /// @notice Pre-authorise a digest that `msg.sender` has signed (or will sign) off-chain.
    /// @dev Keyed by msg.sender: nobody can register consent on someone else's behalf.
    function registerConsent(bytes32 digest) external {
        _consent[msg.sender][digest] = true;
        emit ConsentRegistered(msg.sender, digest);
    }

    /// @notice Withdraw a consent that has not yet been consumed.
    function revokeConsent(bytes32 digest) external {
        delete _consent[msg.sender][digest];
        emit ConsentRevoked(msg.sender, digest);
    }

    function hasConsent(address signer, bytes32 digest) public view returns (bool) {
        return _consent[signer][digest];
    }

    /// @dev Reverts unless `signer` registered `digest`. Single use.
    function _consumeConsent(address signer, bytes32 digest) internal {
        if (!_consent[signer][digest]) revert NoPQConsent(signer, digest);
        delete _consent[signer][digest];
        emit ConsentConsumed(signer, digest);
    }
}
