// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import {PQConsent} from "./PQConsent.sol";

/// @title PQGatedPermit
/// @notice Drop-in replacement for OpenZeppelin's ERC20Permit. A permit is valid only if
///         the owner pre-registered its EIP-712 digest via `registerConsent` in a normal
///         (on QoreChain: PQ-authorised) transaction.
/// @dev Cost: the gasless approval UX is lost, since the owner has to send one tx.
///      That is intended: a signature that never touches the owner's PQ key can't move funds.
abstract contract PQGatedPermit is ERC20Permit, PQConsent {
    /// @dev Same as ERC-2612 / OZ (OZ's constant is private).
    bytes32 public constant PERMIT_TYPEHASH =
        keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)");

    /// @notice The EIP-712 digest the owner must register before calling `permit`.
    function permitDigest(address owner, address spender, uint256 value, uint256 nonce, uint256 deadline)
        public
        view
        returns (bytes32)
    {
        return _hashTypedDataV4(keccak256(abi.encode(PERMIT_TYPEHASH, owner, spender, value, nonce, deadline)));
    }

    /// @inheritdoc ERC20Permit
    function permit(
        address owner,
        address spender,
        uint256 value,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) public virtual override {
        _consumeConsent(owner, permitDigest(owner, spender, value, nonces(owner), deadline));
        super.permit(owner, spender, value, deadline, v, r, s);
    }
}
