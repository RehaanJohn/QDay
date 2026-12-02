// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {SignatureChecker} from "@openzeppelin/contracts/utils/cryptography/SignatureChecker.sol";

/// Fixture: ERC-1271 path. Security depends on what the wallet's isValidSignature checks.
contract OrderBook {
    function fill(address maker, bytes32 orderHash, bytes calldata sig) external view returns (bool) {
        return SignatureChecker.isValidSignatureNow(maker, orderHash, sig);
    }
}
