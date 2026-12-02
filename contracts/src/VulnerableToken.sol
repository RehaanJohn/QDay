// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";

/// @title VulnerableToken ("before")
/// @notice Plain OpenZeppelin ERC20Permit. Anyone holding the owner's classical key can
///         sign a permit offline, and any account can relay it.
/// @dev Constructor args: (address holder, uint256 supply). The whole supply is minted to `holder`.
contract VulnerableToken is ERC20, ERC20Permit {
    constructor(address holder, uint256 supply) ERC20("QoreGap Vulnerable", "VULN") ERC20Permit("QoreGap Vulnerable") {
        _mint(holder, supply);
    }
}
