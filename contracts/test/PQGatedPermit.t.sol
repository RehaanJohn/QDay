// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {VulnerableToken} from "../src/VulnerableToken.sol";
import {GatedToken} from "../src/GatedToken.sol";
import {PQConsent} from "../src/PQConsent.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract PQGatedPermitTest is Test {
    uint256 constant SUPPLY = 1000 ether;

    uint256 victimPk = 0xA11CE;
    address victim;
    address attacker = makeAddr("attacker");

    VulnerableToken vuln;
    GatedToken gated;

    function setUp() public {
        victim = vm.addr(victimPk);
        vuln = new VulnerableToken(victim, SUPPLY);
        gated = new GatedToken(victim, SUPPLY);
    }

    // ---- helpers ----

    function _sign(ERC20Permit token, address spender, uint256 value, uint256 nonce, uint256 deadline)
        internal
        view
        returns (bytes32 digest, uint8 v, bytes32 r, bytes32 s)
    {
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"),
                victim,
                spender,
                value,
                nonce,
                deadline
            )
        );
        digest = keccak256(abi.encodePacked("\x19\x01", token.DOMAIN_SEPARATOR(), structHash));
        (v, r, s) = vm.sign(victimPk, digest);
    }

    // ---- the "before": attack works ----

    function test_attack_drainsVulnerableToken() public {
        uint256 deadline = block.timestamp + 1 hours;
        (, uint8 v, bytes32 r, bytes32 s) = _sign(vuln, attacker, SUPPLY, 0, deadline);

        vm.startPrank(attacker); // victim never sends a tx
        vuln.permit(victim, attacker, SUPPLY, deadline, v, r, s);
        vuln.transferFrom(victim, attacker, SUPPLY);
        vm.stopPrank();

        assertEq(vuln.balanceOf(victim), 0);
        assertEq(vuln.balanceOf(attacker), SUPPLY);
    }

    // ---- the "after" ----

    /// (a) permit without consent reverts NoPQConsent
    function test_a_permitWithoutConsentReverts() public {
        uint256 deadline = block.timestamp + 1 hours;
        (bytes32 digest, uint8 v, bytes32 r, bytes32 s) = _sign(gated, attacker, SUPPLY, 0, deadline);

        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(PQConsent.NoPQConsent.selector, victim, digest));
        gated.permit(victim, attacker, SUPPLY, deadline, v, r, s);
        assertEq(gated.balanceOf(victim), SUPPLY);
    }

    /// digest helper matches the real EIP-712 digest
    function test_permitDigestMatchesEIP712() public view {
        uint256 deadline = block.timestamp + 1 hours;
        (bytes32 digest,,,) = _sign(gated, attacker, 5 ether, 0, deadline);
        assertEq(gated.permitDigest(victim, attacker, 5 ether, 0, deadline), digest);
    }

    /// (b) with consent: succeeds
    function test_b_permitWithConsentSucceedsFromUnrelatedRelayer() public {
        address spender = makeAddr("spender");
        address relayer = makeAddr("relayer");
        uint256 deadline = block.timestamp + 1 hours;
        (bytes32 digest, uint8 v, bytes32 r, bytes32 s) = _sign(gated, spender, 100 ether, 0, deadline);

        vm.prank(victim);
        gated.registerConsent(digest);
        assertTrue(gated.hasConsent(victim, digest));

        vm.expectEmit(true, true, false, true, address(gated));
        emit IERC20.Approval(victim, spender, 100 ether);
        vm.prank(relayer);
        gated.permit(victim, spender, 100 ether, deadline, v, r, s);
        assertEq(gated.allowance(victim, spender), 100 ether);
        assertEq(gated.nonces(victim), 1);
        assertFalse(gated.hasConsent(victim, digest));
    }

    /// (c) consent is single use (the nonce also moves, but consent is consumed on its own)
    function test_c_consentSingleUse() public {
        address spender = makeAddr("spender");
        uint256 deadline = block.timestamp + 1 hours;
        (bytes32 digest, uint8 v, bytes32 r, bytes32 s) = _sign(gated, spender, 1 ether, 0, deadline);
        vm.prank(victim);
        gated.registerConsent(digest);
        gated.permit(victim, spender, 1 ether, deadline, v, r, s);

        // second permit for nonce 1 without fresh consent fails
        (bytes32 digest2, uint8 v2, bytes32 r2, bytes32 s2) = _sign(gated, spender, 1 ether, 1, deadline);
        vm.expectRevert(abi.encodeWithSelector(PQConsent.NoPQConsent.selector, victim, digest2));
        gated.permit(victim, spender, 1 ether, deadline, v2, r2, s2);
    }

    /// (d) consent for one tuple doesn't authorise another (spender / value / nonce / deadline)
    function test_d_mismatchedDigestFails() public {
        address spender = makeAddr("spender");
        uint256 deadline = block.timestamp + 1 hours;
        (bytes32 okDigest,,,) = _sign(gated, spender, 1 ether, 0, deadline);
        vm.prank(victim);
        gated.registerConsent(okDigest);

        // wrong spender
        (, uint8 v, bytes32 r, bytes32 s) = _sign(gated, attacker, 1 ether, 0, deadline);
        vm.expectRevert();
        gated.permit(victim, attacker, 1 ether, deadline, v, r, s);
        // wrong value
        (, v, r, s) = _sign(gated, spender, 2 ether, 0, deadline);
        vm.expectRevert();
        gated.permit(victim, spender, 2 ether, deadline, v, r, s);
        // wrong deadline
        (, v, r, s) = _sign(gated, spender, 1 ether, 0, deadline + 1);
        vm.expectRevert();
        gated.permit(victim, spender, 1 ether, deadline + 1, v, r, s);
        // wrong nonce: signature over nonce 1 while chain nonce is 0
        (, v, r, s) = _sign(gated, spender, 1 ether, 1, deadline);
        vm.expectRevert();
        gated.permit(victim, spender, 1 ether, deadline, v, r, s);

        assertTrue(gated.hasConsent(victim, okDigest), "original consent untouched");
    }

    /// (e) revoked consent fails
    function test_e_revokedConsentFails() public {
        address spender = makeAddr("spender");
        uint256 deadline = block.timestamp + 1 hours;
        (bytes32 digest, uint8 v, bytes32 r, bytes32 s) = _sign(gated, spender, 1 ether, 0, deadline);
        vm.startPrank(victim);
        gated.registerConsent(digest);
        gated.revokeConsent(digest);
        vm.stopPrank();

        vm.expectRevert(abi.encodeWithSelector(PQConsent.NoPQConsent.selector, victim, digest));
        gated.permit(victim, spender, 1 ether, deadline, v, r, s);
    }

    /// (f) expired deadline still fails even with consent, and consent survives the failed call
    function test_f_expiredDeadlineFails() public {
        address spender = makeAddr("spender");
        uint256 deadline = block.timestamp + 1 hours;
        (bytes32 digest, uint8 v, bytes32 r, bytes32 s) = _sign(gated, spender, 1 ether, 0, deadline);
        vm.prank(victim);
        gated.registerConsent(digest);

        vm.warp(deadline + 1);
        vm.expectRevert(abi.encodeWithSelector(ERC20Permit.ERC2612ExpiredSignature.selector, deadline));
        gated.permit(victim, spender, 1 ether, deadline, v, r, s);
        assertTrue(gated.hasConsent(victim, digest));
    }

    /// third party can't register consent on the victim's behalf
    function test_frontRun_cannotRegisterForOthers() public {
        uint256 deadline = block.timestamp + 1 hours;
        (bytes32 digest, uint8 v, bytes32 r, bytes32 s) = _sign(gated, attacker, SUPPLY, 0, deadline);

        vm.startPrank(attacker);
        gated.registerConsent(digest); // registers for attacker, not victim
        vm.expectRevert(abi.encodeWithSelector(PQConsent.NoPQConsent.selector, victim, digest));
        gated.permit(victim, attacker, SUPPLY, deadline, v, r, s);
        vm.stopPrank();
    }

    /// regular transfers / approve unaffected
    function test_normalTransfersUnaffected() public {
        vm.prank(victim);
        gated.transfer(attacker, 1 ether);
        assertEq(gated.balanceOf(attacker), 1 ether);
    }

    function testFuzz_noConsentNoPermit(address spender, uint256 value, uint256 deadline) public {
        vm.assume(spender != address(0));
        deadline = bound(deadline, block.timestamp, type(uint64).max);
        (, uint8 v, bytes32 r, bytes32 s) = _sign(gated, spender, value, 0, deadline);
        vm.expectRevert();
        gated.permit(victim, spender, value, deadline, v, r, s);
    }
}
