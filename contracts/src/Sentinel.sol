// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;

import {LendingPool} from "./LendingPool.sol";
import {IERC20} from "./interfaces/IERC20.sol";
import {SentinelRisk} from "./SentinelRisk.sol";

/// @notice Non-custodial policy for the pool's immutable debt token.
contract Sentinel is SentinelRisk {
    struct Policy {
        address agent;
        uint256 perAction;
        uint256 budget;
        uint256 spent;
        uint256 expires;
        uint256 nonce;
    }

    enum Gate {
        READY,
        DISABLED,
        PAUSED,
        EXPIRED,
        STALE,
        HEALTHY,
        ALREADY_HANDLED,
        NO_FUNDS,
        NO_IMPROVEMENT
    }

    struct Proposal {
        Position metrics;
        Policy policy;
        uint256 available;
        uint256 amount;
        uint256 afterBps;
        Gate gate;
    }

    IERC20 public immutable token;
    mapping(address => Policy) public policies;
    mapping(address => mapping(bytes32 => bool)) public handledObservation;
    bool private entered;

    error InvalidPolicy();
    error Unauthorized();
    error StaleDecision();
    error PolicyBlocked(Gate reason);
    error InvalidAmount();
    error TransferFailed();
    error Reentrancy();

    event PolicyChanged(address indexed borrower, address indexed agent, uint256 nonce);
    event Protected(
        address indexed borrower,
        uint256 indexed nonce,
        bytes32 observation,
        uint256 amount,
        uint256 beforeBps,
        uint256 afterBps
    );

    constructor(LendingPool pool_) SentinelRisk(pool_) {
        token = pool_.debtAsset();
    }

    modifier nonReentrant() {
        if (entered) revert Reentrancy();
        entered = true;
        _;
        entered = false;
    }

    function authorize(address agent, uint256 perAction, uint256 budget, uint256 expires) external {
        if (agent == address(0) || perAction == 0 || budget < perAction || expires <= block.timestamp) {
            revert InvalidPolicy();
        }
        uint256 nonce = policies[msg.sender].nonce + 1;
        policies[msg.sender] = Policy(agent, perAction, budget, 0, expires, nonce);
        emit PolicyChanged(msg.sender, agent, nonce);
    }

    function disable() external {
        Policy storage p = policies[msg.sender];
        p.agent = address(0);
        emit PolicyChanged(msg.sender, address(0), ++p.nonce);
    }

    function preview(address user) public view returns (Proposal memory q) {
        q.metrics = position(user);
        q.policy = policies[user];
        Policy memory p = q.policy;
        q.afterBps = q.metrics.ratioBps;
        q.available = _min(
            _min(p.budget - p.spent, p.perAction), _min(token.allowance(user, address(this)), token.balanceOf(user))
        );
        if (p.agent == address(0)) {
            q.gate = Gate.DISABLED;
        } else if (pool.guardian().paused()) {
            q.gate = Gate.PAUSED;
        } else if (block.timestamp >= p.expires) {
            q.gate = Gate.EXPIRED;
        } else if (!q.metrics.fresh) {
            q.gate = Gate.STALE;
        } else if (q.metrics.risk == Risk.SAFE) {
            q.gate = Gate.HEALTHY;
        } else if (handledObservation[user][q.metrics.observation]) {
            q.gate = Gate.ALREADY_HANDLED;
        } else if (q.available == 0) {
            q.gate = Gate.NO_FUNDS;
        } else {
            (q.amount, q.afterBps) = _quote(q.metrics, q.available);
            if (q.amount == 0) q.gate = Gate.NO_IMPROVEMENT;
        }
    }

    function execute(address user, uint256 nonce, bytes32 observation, uint256 amount) external nonReentrant {
        Proposal memory q = preview(user);
        if (msg.sender != q.policy.agent) revert Unauthorized();
        if (nonce != q.policy.nonce || observation != q.metrics.observation) revert StaleDecision();
        if (q.gate != Gate.READY) revert PolicyBlocked(q.gate);
        if (amount == 0 || amount > q.amount) revert InvalidAmount();
        policies[user].spent += amount;
        policies[user].nonce++;
        handledObservation[user][observation] = true;
        if (!token.transferFrom(user, address(this), amount) || !token.approve(address(pool), amount)) {
            revert TransferFailed();
        }
        pool.repay(user, amount);
        uint256 afterBps = pool.currentRatioBps(user);
        if (afterBps <= q.metrics.ratioBps) revert InvalidAmount();
        emit Protected(user, nonce, observation, amount, q.metrics.ratioBps, afterBps);
    }

    function _min(uint256 a, uint256 b) private pure returns (uint256) {
        return a < b ? a : b;
    }
}
