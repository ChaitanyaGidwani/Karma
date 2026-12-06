# Continuity submission

Baseline commit: `29d3d6114446ce58b314eb127775360c4be0429d`, dated 2026-08-21. The existing lending protocol, Python model, signer and dashboard predate Sentinel. The working-tree changes relative to this SHA identify the submission work.

| Area | Existing Karma | Sentinel additions |
|---|---|---|
| Solidity | Guardian, ScoreOracle, RiskParams, LendingPool, test ERC-20s and static oracle | Oracle timestamps, deterministic position/repayment quote and a separate borrower-authorized controller |
| Model and service | Synthetic credit model, feature provenance, FastAPI, EIP-712 attestations | Bounded action recommendation over contract data in a separate worker. Explicit chain selection for signer deployment lookup |
| Execution | Borrower UI and existing repay-on-behalf method | Policy/allowance checks, fixed repayment target, simulation, durable signed intent, receipt verification |
| Frontend | Wallet, score verification, borrow/deposit, model report | Dark dashboard, Hedera network, protection grants, test prices, activity journal, confirmed before/after and explorer links |
| Deployment | Anvil and Sepolia Foundry script, binding generator | Sentinel instance, Hedera relay and chain guard, staged address book, post-broadcast receipt verification |
| Evidence | 104 Foundry and 80 Python tests | Risk and policy tests, bounded-decision tests and disposable Anvil worker integration |

## Verified demo evidence

The Anvil rehearsal with the local Ollama model `qwen2.5-coder:14b` selected a repayment of about 83.97 kUSDC. Sentinel's receipt showed collateralization increasing from 119.99% to 130.99%. The borrower had posted 1 kWETH and borrowed 1,000 kUSDC. The operator lowered the price to $1,200 and the subsequent worker run held the position. The ephemeral Anvil chain was torn down after verification. The local run command is in [Deployment](DEPLOYMENT.md).

For review use `git diff 29d3d6114446ce58b314eb127775360c4be0429d` and `git status --short` to include new files until committed. No public Hedera deployment, video or partner submission has been recorded by this implementation. ETHGlobal requires continuity submissions to identify the starting work. [Event submission details](https://ethglobal.com/events/agenticmarkets/info/details)
