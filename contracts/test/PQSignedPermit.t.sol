// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {PQPermitToken} from "../src/PQPermitToken.sol";
import {PQSignedPermit} from "../src/PQSignedPermit.sol";
import {PQConsent} from "../src/PQConsent.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";

/// Mock of QoreChain's PQC Key Status precompile (0x0a02).
contract MockKeyStatus {
    mapping(address => bytes) public keys;
    mapping(address => bool) public proven;
    function set(address a, bytes calldata pk, bool p) external { keys[a] = pk; proven[a] = p; }
    function pqcKeyStatus(address a) external view returns (bool, uint8, bytes memory, bool) {
        return (keys[a].length > 0, 1, keys[a], proven[a]);
    }
}

/// Mock of QoreChain's PQC Verify precompile (0x0a01). Real ML-DSA can't run in the EVM, so a
/// "signature" here is keccak256(pubkey, message). The real precompile was checked against
/// the qorechain pqc JS library on testnet (demo/probe-precompile.ts).
contract MockVerify {
    function pqcVerify(bytes calldata pk, bytes calldata sig, bytes calldata msg_) external pure returns (bool) {
        return keccak256(sig) == keccak256(abi.encode(keccak256(abi.encode(pk, msg_))));
    }
}

contract PQSignedPermitTest is Test {
    address constant VERIFY = 0x0000000000000000000000000000000000000a01;
    address constant STATUS = 0x0000000000000000000000000000000000000a02;

    uint256 victimPk = 0xA11CE;
    address victim;
    address relayer = makeAddr("relayer");
    address spender = makeAddr("spender");
    bytes pqPub = new bytes(2592);
    PQPermitToken token;

    function setUp() public {
        pqPub[0] = 0x5e;
        victim = vm.addr(victimPk);
        token = new PQPermitToken(victim, 1000 ether);
        vm.etch(VERIFY, address(new MockVerify()).code);
        vm.etch(STATUS, address(new MockKeyStatus()).code);
        MockKeyStatus(STATUS).set(victim, pqPub, true);
    }

    function _pqSign(bytes memory pk, bytes32 digest) internal pure returns (bytes memory) {
        return abi.encode(keccak256(abi.encode(pk, abi.encodePacked(bytes18("qoregap-permit-v1|"), digest))));
    }

    /// a signature over the BARE digest (no domain prefix) must not be accepted
    function test_rawDigestSignatureRejected() public {
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 digest = token.permitDigest(victim, spender, 50 ether, 0, deadline);
        bytes memory rawSig = abi.encode(keccak256(abi.encode(pqPub, abi.encodePacked(digest))));
        vm.expectRevert(abi.encodeWithSelector(PQSignedPermit.InvalidPQSignature.selector, victim));
        token.permitPQ(victim, spender, 50 ether, deadline, rawSig);
    }

    function test_pqPermitMessageLayout() public view {
        bytes32 digest = token.permitDigest(victim, spender, 1, 0, 2);
        bytes memory m = token.pqPermitMessage(victim, spender, 1, 0, 2);
        assertEq(m.length, 50);
        assertEq(m, abi.encodePacked("qoregap-permit-v1|", digest));
    }

    function test_gaslessPQPermit_relayedByAnyone() public {
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _pqSign(pqPub, token.permitDigest(victim, spender, 50 ether, 0, deadline));
        vm.prank(relayer); // victim sends nothing: gasless
        token.permitPQ(victim, spender, 50 ether, deadline, sig);
        assertEq(token.allowance(victim, spender), 50 ether);
        assertEq(token.nonces(victim), 1);
    }

    function test_replayFails() public {
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _pqSign(pqPub, token.permitDigest(victim, spender, 50 ether, 0, deadline));
        vm.prank(relayer);
        token.permitPQ(victim, spender, 50 ether, deadline, sig);
        vm.prank(makeAddr("secondRelayer"));
        vm.expectRevert(abi.encodeWithSelector(PQSignedPermit.InvalidPQSignature.selector, victim));
        token.permitPQ(victim, spender, 50 ether, deadline, sig);
        assertEq(token.allowance(victim, spender), 50 ether);
        assertEq(token.nonces(victim), 1);
    }

    function test_wrongKeyFails() public {
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _pqSign(hex"bad0", token.permitDigest(victim, spender, 50 ether, 0, deadline));
        vm.expectRevert(abi.encodeWithSelector(PQSignedPermit.InvalidPQSignature.selector, victim));
        token.permitPQ(victim, spender, 50 ether, deadline, sig);
    }

    function test_tamperedParamsFail() public {
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _pqSign(pqPub, token.permitDigest(victim, spender, 50 ether, 0, deadline));
        vm.expectRevert(abi.encodeWithSelector(PQSignedPermit.InvalidPQSignature.selector, victim));
        token.permitPQ(victim, relayer, 50 ether, deadline, sig); // spender swapped
        vm.expectRevert(abi.encodeWithSelector(PQSignedPermit.InvalidPQSignature.selector, victim));
        token.permitPQ(victim, spender, 1000 ether, deadline, sig); // value bumped
    }

    function test_expiredFails() public {
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _pqSign(pqPub, token.permitDigest(victim, spender, 50 ether, 0, deadline));
        vm.warp(deadline + 1);
        vm.expectRevert(abi.encodeWithSelector(ERC20Permit.ERC2612ExpiredSignature.selector, deadline));
        token.permitPQ(victim, spender, 50 ether, deadline, sig);
    }

    function test_noRegisteredKeyFails() public {
        address other = makeAddr("noPQ");
        vm.expectRevert(abi.encodeWithSelector(PQSignedPermit.PQKeyNotRegistered.selector, other));
        token.permitPQ(other, spender, 1, block.timestamp, hex"00");
    }

    function test_possessionNotProvenFails() public {
        MockKeyStatus(STATUS).set(victim, pqPub, false);
        vm.expectRevert(abi.encodeWithSelector(PQSignedPermit.PQKeyNotRegistered.selector, victim));
        token.permitPQ(victim, spender, 1, block.timestamp, hex"00");
    }

    function test_inactivePrecompileFailsClosed() public {
        vm.etch(VERIFY, ""); // like mainnet today: empty account returns success + empty data
        uint256 deadline = block.timestamp + 1 hours;
        bytes memory sig = _pqSign(pqPub, token.permitDigest(victim, spender, 50 ether, 0, deadline));
        vm.expectRevert(PQSignedPermit.PQPrecompileUnavailable.selector);
        token.permitPQ(victim, spender, 50 ether, deadline, sig);
    }

    function test_keyStatusRejectsTruncatedKey() public {
        vm.mockCall(
            STATUS,
            abi.encodeWithSignature("pqcKeyStatus(address)", victim),
            abi.encode(uint256(1), uint256(1), uint256(128), uint256(1), uint256(2592))
        );
        vm.expectRevert(PQSignedPermit.PQPrecompileUnavailable.selector);
        token.pqPublicKey(victim);
    }

    function test_keyStatusRejectsInvalidOffset() public {
        vm.mockCall(
            STATUS,
            abi.encodeWithSignature("pqcKeyStatus(address)", victim),
            abi.encode(uint256(1), uint256(1), uint256(160), uint256(1), uint256(0))
        );
        vm.expectRevert(PQSignedPermit.PQPrecompileUnavailable.selector);
        token.pqPublicKey(victim);
    }

    function test_keyStatusRejectsUnsupportedAlgorithm() public {
        vm.mockCall(
            STATUS, abi.encodeWithSignature("pqcKeyStatus(address)", victim), abi.encode(true, uint8(2), pqPub, true)
        );
        vm.expectRevert(abi.encodeWithSelector(PQSignedPermit.PQKeyNotRegistered.selector, victim));
        token.pqPublicKey(victim);
    }

    function test_keyStatusRejectsWrongKeySize() public {
        MockKeyStatus(STATUS).set(victim, hex"5eed0001", true);
        vm.expectRevert(abi.encodeWithSelector(PQSignedPermit.PQKeyNotRegistered.selector, victim));
        token.pqPublicKey(victim);
    }

    function test_verifyRejectsNonBooleanAndLeavesAllowanceAndNonceUnchanged() public {
        vm.mockCall(VERIFY, abi.encodeWithSignature("pqcVerify(bytes,bytes,bytes)"), abi.encode(uint256(2)));
        vm.expectRevert(PQSignedPermit.PQPrecompileUnavailable.selector);
        token.permitPQ(victim, spender, 50 ether, block.timestamp, hex"00");
        assertEq(token.allowance(victim, spender), 0);
        assertEq(token.nonces(victim), 0);
    }

    /// the Q-Day attacker (classical key only) still can't use the classical path
    function test_classicalPermitStillGated() public {
        uint256 deadline = block.timestamp + 1 hours;
        bytes32 digest = token.permitDigest(victim, relayer, 1000 ether, 0, deadline);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(victimPk, digest);
        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSelector(PQConsent.NoPQConsent.selector, victim, digest));
        token.permit(victim, relayer, 1000 ether, deadline, v, r, s);
    }
}
