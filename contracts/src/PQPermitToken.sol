// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import {PQSignedPermit} from "./PQSignedPermit.sol";

/// @title PQPermitToken ("after", gasless variant)
/// @notice Classical `permit` is consent-gated, and `permitPQ` restores gasless approvals using an
///         ML-DSA-87 signature verified on-chain (QoreChain testnet precompiles).
/// @dev Constructor args: (address holder, uint256 supply). The whole supply is minted to `holder`.
contract PQPermitToken is ERC20, PQSignedPermit {
    constructor(address holder, uint256 supply) ERC20("QoreGap PQ Permit", "PQP") ERC20Permit("QoreGap PQ Permit") {
        _mint(holder, supply);
    }
}
