// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import {PQGatedPermit} from "./PQGatedPermit.sol";

/// @title GatedToken ("after")
/// @notice VulnerableToken with the one-line fix: inherit PQGatedPermit.
/// @dev Constructor args: (address holder, uint256 supply). The whole supply is minted to `holder`.
contract GatedToken is ERC20, PQGatedPermit {
    constructor(address holder, uint256 supply) ERC20("QoreGap Gated", "GATED") ERC20Permit("QoreGap Gated") {
        _mint(holder, supply);
    }
}
