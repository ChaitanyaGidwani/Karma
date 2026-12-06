// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;

import {KarmaFixture} from "./utils/KarmaFixture.sol";
import {LendingPool} from "../src/LendingPool.sol";
import {SentinelRisk} from "../src/SentinelRisk.sol";

contract QuoteHarness is SentinelRisk {
    constructor(LendingPool p) SentinelRisk(p) {}

    function quote(address user, uint256 limit) external view returns (uint256, uint256) {
        return _quote(position(user), limit);
    }
}

contract SentinelRiskTest is KarmaFixture {
    QuoteHarness internal lens;

    function setUp() public override {
        super.setUp();
        lens = new QuoteHarness(pool);
        attest(alice, 600);
        fundCollateral(alice, 1 ether);
        vm.prank(alice);
        pool.borrow(1000e6);
    }

    function price(uint256 value) internal {
        vm.prank(owner);
        priceOracle.setPrice(address(weth), value);
    }

    function testBoundaries() public {
        price(1300e8 + 1e8);
        assertEq(uint8(lens.position(alice).risk), 0);
        price(1300e8);
        assertEq(uint8(lens.position(alice).risk), 1);
        price(1250e8);
        assertFalse(pool.isLiquidatable(alice));
        assertEq(uint8(lens.position(alice).risk), 1);
        price(1250e8 - 1);
        assertTrue(pool.isLiquidatable(alice));
        assertEq(uint8(lens.position(alice).risk), 2);
    }

    function testZeroDebtAndZeroReserve() public {
        assertEq(lens.position(bob).ratioBps, type(uint256).max);
        price(1200e8);
        (uint256 amount,) = lens.quote(alice, 0);
        assertEq(amount, 0);
    }

    function testPriceAgeBoundaryAndScoreFallback() public {
        vm.warp(block.timestamp + 1 hours);
        assertTrue(lens.position(alice).fresh);
        vm.warp(block.timestamp + 1);
        assertFalse(lens.position(alice).fresh);
        vm.warp(block.timestamp + 1 days);
        assertEq(lens.position(alice).liquidationBps, riskParams.worstCaseLiquidationRatioBps());
    }

    function testFuzzQuoteMatchesPoolAfterInterest(uint96 rawLimit, uint16 elapsed) public {
        vm.warp(block.timestamp + bound(elapsed, 1, 3500));
        price(1178e8);
        (uint256 amount, uint256 afterBps) = lens.quote(alice, bound(rawLimit, 1, 1000e6));
        assertEq(lens.position(alice).ratioBps, pool.currentRatioBps(alice));
        if (amount > 0) {
            vm.prank(alice);
            pool.repay(alice, amount);
        }
        assertEq(pool.currentRatioBps(alice), afterBps);
    }
}
