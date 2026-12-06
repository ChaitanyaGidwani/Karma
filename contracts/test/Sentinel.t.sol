// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;

import {KarmaFixture} from "./utils/KarmaFixture.sol";
import {Sentinel} from "../src/Sentinel.sol";

contract SentinelTest is KarmaFixture {
    Sentinel internal sentinel;
    Sentinel.Proposal internal initial;

    function setUp() public override {
        super.setUp();
        sentinel = new Sentinel(pool);
        attest(alice, 600);
        fundCollateral(alice, 1 ether);
        vm.startPrank(alice);
        pool.borrow(1000e6);
        usdc.approve(address(sentinel), 150e6);
        sentinel.authorize(bob, 100e6, 150e6, block.timestamp + 2 hours);
        vm.stopPrank();
        setPrice(1000e8);
        initial = sentinel.preview(alice);
    }

    function setPrice(uint256 p) internal {
        vm.prank(owner);
        priceOracle.setPrice(address(weth), p);
    }

    function execute(Sentinel.Proposal memory q, uint256 amount) internal {
        vm.prank(bob);
        sentinel.execute(alice, q.policy.nonce, q.metrics.observation, amount);
    }

    function testRepaymentUsesOnlyBorrowerApproval() public {
        uint256 balance = usdc.balanceOf(alice);
        execute(initial, initial.amount);
        assertEq(pool.currentRatioBps(alice), initial.afterBps);
        assertEq(pool.debtOf(alice), 900e6);
        assertEq(balance - usdc.balanceOf(alice), initial.amount);
        assertEq(usdc.balanceOf(address(sentinel)), 0);
        assertEq(usdc.allowance(address(sentinel), address(pool)), 0);
    }

    function testCallerAndLimits() public {
        vm.expectRevert(Sentinel.Unauthorized.selector);
        sentinel.execute(alice, initial.policy.nonce, initial.metrics.observation, 1e6);
        vm.expectRevert(Sentinel.InvalidAmount.selector);
        execute(initial, 101e6);
        execute(initial, 100e6);
        setPrice(990e8);
        vm.prank(alice);
        usdc.approve(address(sentinel), 500e6);
        Sentinel.Proposal memory second = sentinel.preview(alice);
        assertEq(second.amount, 50e6);
        vm.expectRevert(Sentinel.InvalidAmount.selector);
        execute(second, 51e6);
        execute(second, 50e6);
        setPrice(980e8);
        assertEq(uint8(sentinel.preview(alice).gate), uint8(Sentinel.Gate.NO_FUNDS));
    }

    function testDuplicateAndNewPolicyInvalidateOldDecision() public {
        execute(initial, initial.amount);
        vm.expectRevert(Sentinel.StaleDecision.selector);
        execute(initial, initial.amount);
        assertEq(uint8(sentinel.preview(alice).gate), uint8(Sentinel.Gate.ALREADY_HANDLED));
        vm.prank(alice);
        sentinel.authorize(bob, 1e6, 10e6, block.timestamp + 600);
        vm.expectRevert(Sentinel.StaleDecision.selector);
        execute(initial, 1e6);
    }

    function testCannotReusePreviouslyConsumedPricePair() public {
        execute(initial, 5e6);
        setPrice(990e8);
        execute(sentinel.preview(alice), 5e6);
        setPrice(1000e8);
        Sentinel.Proposal memory q = sentinel.preview(alice);
        assertEq(q.metrics.observation, initial.metrics.observation);
        assertEq(uint8(q.gate), uint8(Sentinel.Gate.ALREADY_HANDLED));
    }

    function testMissingBalanceOrAllowanceBlocks() public {
        vm.startPrank(alice);
        usdc.approve(address(sentinel), 0);
        assertEq(uint8(sentinel.preview(alice).gate), uint8(Sentinel.Gate.NO_FUNDS));
        usdc.approve(address(sentinel), 100e6);
        usdc.transfer(bob, usdc.balanceOf(alice));
        vm.stopPrank();
        vm.expectRevert(abi.encodeWithSelector(Sentinel.PolicyBlocked.selector, Sentinel.Gate.NO_FUNDS));
        execute(initial, 1e6);
    }

    function testUpdatedPricesInvalidateProposal() public {
        setPrice(990e8);
        vm.expectRevert(Sentinel.StaleDecision.selector);
        execute(initial, initial.amount);
    }

    function testStaleDebtPriceBlocksExecution() public {
        vm.warp(block.timestamp + 1 hours + 1);
        setPrice(1000e8);
        Sentinel.Proposal memory q = sentinel.preview(alice);
        vm.expectRevert(abi.encodeWithSelector(Sentinel.PolicyBlocked.selector, Sentinel.Gate.STALE));
        execute(q, 1e6);
    }

    function testExpiryPauseAndDisable() public {
        vm.prank(owner);
        guardian.pause();
        assertEq(uint8(sentinel.preview(alice).gate), uint8(Sentinel.Gate.PAUSED));
        vm.expectRevert(abi.encodeWithSelector(Sentinel.PolicyBlocked.selector, Sentinel.Gate.PAUSED));
        execute(initial, 1e6);
        vm.prank(owner);
        guardian.unpause();
        vm.warp(initial.policy.expires);
        assertEq(uint8(sentinel.preview(alice).gate), uint8(Sentinel.Gate.EXPIRED));
        vm.expectRevert(abi.encodeWithSelector(Sentinel.PolicyBlocked.selector, Sentinel.Gate.EXPIRED));
        execute(initial, 1e6);
        vm.prank(alice);
        sentinel.disable();
        vm.expectRevert(Sentinel.Unauthorized.selector);
        execute(initial, 1e6);
    }

    function testZeroCollateralAfterLiquidation() public {
        setPrice(1e8);
        usdc.mint(liquidator, 500e6);
        vm.startPrank(liquidator);
        usdc.approve(address(pool), 500e6);
        pool.liquidate(alice, 500e6);
        vm.stopPrank();
        Sentinel.Proposal memory q = sentinel.preview(alice);
        assertEq(q.metrics.collateral, 0);
        assertEq(q.metrics.ratioBps, 0);
        assertEq(uint8(q.gate), uint8(Sentinel.Gate.NO_IMPROVEMENT));
    }
}
