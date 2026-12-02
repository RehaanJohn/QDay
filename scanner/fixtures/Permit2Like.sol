// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";

interface IERC20 { function transferFrom(address, address, uint256) external returns (bool); }

/// Fixture: Permit2-style signature transfer. Users approve this contract once, then sign transfers.
contract Permit2Like is EIP712("Permit2Like", "1") {
    bytes32 constant TRANSFER_TYPEHASH = keccak256("Transfer(address token,address to,uint256 amount,uint256 nonce)");
    mapping(address => uint256) public nonces;

    function permitTransferFrom(address owner, IERC20 token, address to, uint256 amount, bytes calldata sig) external {
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(TRANSFER_TYPEHASH, token, to, amount, nonces[owner]++)));
        require(ECDSA.recover(digest, sig) == owner, "bad sig");
        token.transferFrom(owner, to, amount);
    }
}
