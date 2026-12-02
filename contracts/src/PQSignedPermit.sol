// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PQGatedPermit} from "./PQGatedPermit.sol";

/// @title PQSignedPermit
/// @notice Gasless AND post-quantum: `permitPQ` accepts an ML-DSA-87 signature over the standard
///         ERC-2612 EIP-712 digest, checked against the owner's key registered in QoreChain's
///         PQC module. Classical `permit` stays gated by PQConsent (inherited).
/// @dev Uses QoreChain precompiles (ACTIVE ON TESTNET ONLY as of Dec 2026, governance-controlled):
///        0x...0a01  pqcVerify(bytes pubkey, bytes signature, bytes message) -> bool
///        0x...0a02  pqcKeyStatus(address) -> (bool registered, uint8 alg, bytes pubkey, bool possessionProven)
///      An inactive precompile returns success with empty data. Both precompiles' return data is
///      validated before a key or verification result is trusted.
///      Domain separation: the ML-DSA key also signs the account's chain transactions, and QoreChain
///      says never to sign raw bytes with it outside reserved domains. So the signed message is
///      PQ_PERMIT_DOMAIN || digest (50 bytes), never the bare 32-byte digest. The digest itself already
///      binds chainId and this contract (EIP-712 domain).
///      Cost: about 300k+ gas paid by the relayer (2.6 KB pubkey + 4.6 KB signature).
abstract contract PQSignedPermit is PQGatedPermit {
    /// @notice ASCII prefix of every message signed for `permitPQ`.
    bytes18 public constant PQ_PERMIT_DOMAIN = "qoregap-permit-v1|";

    address internal constant PQC_VERIFY = 0x0000000000000000000000000000000000000a01;
    address internal constant PQC_KEY_STATUS = 0x0000000000000000000000000000000000000a02;
    uint256 private constant ML_DSA_87_ALGORITHM = 1;
    uint256 private constant ML_DSA_87_PUBLIC_KEY_BYTES = 2592;
    uint256 private constant KEY_STATUS_HEAD_BYTES = 4 * 32;
    uint256 private constant KEY_STATUS_MIN_BYTES = KEY_STATUS_HEAD_BYTES + 32;

    error PQPrecompileUnavailable();
    error PQKeyNotRegistered(address owner);
    error InvalidPQSignature(address owner);

    /// @notice ERC-2612 permit authorised by the owner's ML-DSA key instead of secp256k1.
    /// @param pqSignature ML-DSA signature over `pqPermitMessage(owner, spender, value, nonce, deadline)`.
    function permitPQ(address owner, address spender, uint256 value, uint256 deadline, bytes calldata pqSignature)
        external
    {
        if (block.timestamp > deadline) revert ERC2612ExpiredSignature(deadline);
        bytes memory message = pqPermitMessage(owner, spender, value, _useNonce(owner), deadline);
        if (!_pqVerify(pqPublicKey(owner), pqSignature, message)) revert InvalidPQSignature(owner);
        _approve(owner, spender, value);
    }

    /// @notice The exact bytes the owner signs with ML-DSA: "qoregap-permit-v1|" || EIP-712 permit digest.
    function pqPermitMessage(address owner, address spender, uint256 value, uint256 nonce, uint256 deadline)
        public
        view
        returns (bytes memory)
    {
        return abi.encodePacked(PQ_PERMIT_DOMAIN, permitDigest(owner, spender, value, nonce, deadline));
    }

    /// @notice The owner's registered ML-DSA public key (reverts if none or possession not proven).
    function pqPublicKey(address owner) public view returns (bytes memory pubkey) {
        (bool ok, bytes memory ret) =
            PQC_KEY_STATUS.staticcall(abi.encodeWithSignature("pqcKeyStatus(address)", owner));
        if (!ok || ret.length < KEY_STATUS_MIN_BYTES) revert PQPrecompileUnavailable();

        // Read the four ABI head words and the first tail word before decoding the dynamic key.
        (uint256 registered, uint256 algorithm, uint256 keyOffset, uint256 possessionProven, uint256 keyLength) =
            abi.decode(ret, (uint256, uint256, uint256, uint256, uint256));
        uint256 tailBytes = ret.length - KEY_STATUS_MIN_BYTES;
        if (
            registered > 1 || possessionProven > 1 || algorithm > type(uint8).max
                || keyOffset != KEY_STATUS_HEAD_BYTES || keyLength > tailBytes
                || tailBytes != ((keyLength + 31) / 32) * 32
        ) revert PQPrecompileUnavailable();
        if (
            registered == 0 || possessionProven == 0 || algorithm != ML_DSA_87_ALGORITHM
                || keyLength != ML_DSA_87_PUBLIC_KEY_BYTES
        ) revert PQKeyNotRegistered(owner);

        (,, pubkey,) = abi.decode(ret, (bool, uint8, bytes, bool));
    }

    function _pqVerify(bytes memory pubkey, bytes calldata sig, bytes memory message) internal view returns (bool) {
        (bool ok, bytes memory ret) =
            PQC_VERIFY.staticcall(abi.encodeWithSignature("pqcVerify(bytes,bytes,bytes)", pubkey, sig, message));
        if (!ok || ret.length != 32) revert PQPrecompileUnavailable();
        uint256 valid = abi.decode(ret, (uint256));
        if (valid > 1) revert PQPrecompileUnavailable();
        return valid == 1;
    }
}
