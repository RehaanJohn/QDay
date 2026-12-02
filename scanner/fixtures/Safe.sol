// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Fixture: msg.sender-only auth. Every state change needs a (PQ-authorised) tx from the owner.
contract SafeVault {
    mapping(address => uint256) public balance;
    function deposit() external payable { balance[msg.sender] += msg.value; }
    function withdraw(uint256 amount) external {
        balance[msg.sender] -= amount; // ecrecover mentioned in a comment must not trigger
        payable(msg.sender).transfer(amount);
    }
}
