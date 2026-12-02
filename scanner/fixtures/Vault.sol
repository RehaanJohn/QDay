// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Fixture: raw ecrecover authorisation. Anyone with the classical key can withdraw.
contract Vault {
    mapping(address => uint256) public balance;
    mapping(address => uint256) public nonce;

    function deposit() external payable { balance[msg.sender] += msg.value; }

    function withdrawWithSig(address owner, address to, uint256 amount, uint8 v, bytes32 r, bytes32 s) external {
        bytes32 h = keccak256(abi.encodePacked(owner, to, amount, nonce[owner]++, address(this)));
        require(ecrecover(h, v, r, s) == owner, "bad sig");
        balance[owner] -= amount;
        payable(to).transfer(amount);
    }
}
