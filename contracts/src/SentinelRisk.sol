// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;

import {LendingPool} from "./LendingPool.sol";
import {IRiskParams} from "./interfaces/IRiskParams.sol";
import {IPriceOracle} from "./interfaces/IPriceOracle.sol";

interface ITimestampedPriceOracle is IPriceOracle {
    function updatedAt(address token) external view returns (uint256);
}

/// @notice Quotes use the same underlying units, index and governed curve as LendingPool.
contract SentinelRisk {
    enum Risk {
        SAFE,
        WARNING,
        CRITICAL
    }

    struct Position {
        uint256 debt;
        uint256 scaledDebt;
        uint256 index;
        uint256 collateral;
        uint256 collateralUsd;
        uint256 collateralPrice;
        uint256 debtPrice;
        uint256 collateralUpdated;
        uint256 debtUpdated;
        uint256 borrowBps;
        uint256 liquidationBps;
        uint256 ratioBps;
        uint256 distanceBps;
        bool fresh;
        Risk risk;
        bytes32 observation;
    }

    uint256 internal constant WAD = 1e18;
    uint256 internal constant BPS = 10_000;
    uint256 public constant MAX_PRICE_AGE = 1 hours;
    LendingPool public immutable pool;
    uint256 private immutable collateralUnit;
    uint256 private immutable debtUnit;

    constructor(LendingPool pool_) {
        pool = pool_;
        collateralUnit = 10 ** pool_.collateralAsset().decimals();
        debtUnit = 10 ** pool_.debtAsset().decimals();
    }

    function position(address user) public view returns (Position memory p) {
        ITimestampedPriceOracle feed = ITimestampedPriceOracle(address(pool.priceOracle()));
        address collateral = address(pool.collateralAsset());
        address debt = address(pool.debtAsset());
        p.collateralPrice = feed.priceOf(collateral);
        p.debtPrice = feed.priceOf(debt);
        p.collateralUpdated = feed.updatedAt(collateral);
        p.debtUpdated = feed.updatedAt(debt);
        p.fresh = _fresh(p.collateralUpdated) && _fresh(p.debtUpdated);
        p.observation = keccak256(abi.encode(feed, p.collateralUpdated, p.debtUpdated, p.collateralPrice, p.debtPrice));
        p.collateral = pool.collateralOf(user);
        p.collateralUsd = p.collateral * p.collateralPrice / collateralUnit;
        p.debt = pool.debtOf(user);
        p.scaledDebt = pool.scaledDebtOf(user);
        p.index = pool.currentBorrowIndex();
        IRiskParams curve = pool.riskParams();
        (uint16 score, bool valid) = pool.scoreOracle().scoreOf(user);
        p.borrowBps = valid ? curve.collateralRatioBps(score) : curve.worstCaseRatioBps();
        p.liquidationBps = valid ? curve.liquidationRatioBps(score) : curve.worstCaseLiquidationRatioBps();
        p.ratioBps = _ratio(p, p.debt);
        p.distanceBps =
            p.debt == 0 ? type(uint256).max : p.ratioBps > p.liquidationBps ? p.ratioBps - p.liquidationBps : 0;
        if (p.ratioBps < p.liquidationBps) p.risk = Risk.CRITICAL;
        else if (p.debt != 0 && p.ratioBps <= p.borrowBps) p.risk = Risk.WARNING;
    }

    function _fresh(uint256 timestamp) private view returns (bool) {
        return timestamp != 0 && timestamp <= block.timestamp && block.timestamp - timestamp <= MAX_PRICE_AGE;
    }

    function _ratio(Position memory p, uint256 debt) private view returns (uint256) {
        if (debt == 0) return type(uint256).max;
        return p.collateralUsd * BPS / (debt * p.debtPrice / debtUnit);
    }

    function _ceil(uint256 numerator, uint256 divisor) private pure returns (uint256) {
        return numerator == 0 ? 0 : (numerator - 1) / divisor + 1;
    }

    /// @notice Smallest payment reaching the target, bounded by available authorization.
    /// One extra percentage point avoids immediately re-triggering at the borrow boundary.
    function _quote(Position memory p, uint256 available) internal view returns (uint256 amount, uint256 afterBps) {
        if (!p.fresh || p.risk == Risk.SAFE || available == 0) return (0, p.ratioBps);
        uint256 maxUsd = p.collateralUsd * BPS / (p.borrowBps + 100);
        uint256 maxDebt = ((maxUsd + 1) * debtUnit - 1) / p.debtPrice;
        uint256 maxScaled = maxDebt * WAD / p.index;
        amount = _ceil((p.scaledDebt - maxScaled) * p.index, WAD);
        if (amount > available) amount = available;
        uint256 burned = amount >= p.debt ? p.scaledDebt : amount * WAD / p.index;
        uint256 afterDebt = _ceil((p.scaledDebt - burned) * p.index, WAD);
        // Pool ratios are undefined for nonzero debt valued at less than one USD atom.
        if (afterDebt != 0 && afterDebt * p.debtPrice / debtUnit == 0) return (0, p.ratioBps);
        afterBps = _ratio(p, afterDebt);
        if (afterBps <= p.ratioBps) return (0, p.ratioBps);
    }
}
