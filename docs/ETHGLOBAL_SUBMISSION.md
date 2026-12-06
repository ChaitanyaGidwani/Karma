# ETHGlobal submission checklist

**Entry:** Karma Sentinel · Ship a Feature / Extend Open Source. The starting point is Karma’s existing lending protocol. Sentinel’s event implementation is [ad1310b](https://github.com/ChaitanyaGidwani/Karma/commit/ad1310b). Its immediate pre-Sentinel parent is [f5d5e86](https://github.com/ChaitanyaGidwani/Karma/commit/f5d5e86).

**Deadline:** Sunday, 6 December 2026 at 22:30 IST (17:00 UTC). Internal target is 21:30 IST. [ETHGlobal event details](https://ethglobal.com/events/agenticmarkets/info/details)

## Verified before deployment

- [x] Public GitHub default branch contains Sentinel’s implementation. Verified by querying the remote HEAD. [Karma repository](https://github.com/ChaitanyaGidwani/Karma)
- [x] ScoreOracle recovers and verifies the EIP-712 attestation relative to the chain and oracle address. The borrow path requires that score. [ScoreOracle](../contracts/src/ScoreOracle.sol) · [LendingPool](../contracts/src/LendingPool.sol) · [Cross-language test](../contracts/test/CrossLanguageSignature.t.sol)
- [x] Sentinel calculates loan risk and enforces the borrower’s grant, caps, expiry, price freshness and replay controls. The worker validates quotes and verifies the actual repayment event. [Risk tests](../contracts/test/SentinelRisk.t.sol) · [Policy tests](../contracts/test/Sentinel.t.sol) · [Agent](../web/agent/run.mts)
- [x] The live Qwen rehearsal on Anvil produced a model-selected repayment of about 83.97 kUSDC and a receipt-confirmed change from 119.99% to 130.99%. The local browser showed the decision and confirmed ratio. The integration suite exercised receipt recovery after restart. [Rehearsal write-up](HACKATHON_CHANGES.md) · [Integration test](../tests/test_sentinel_agent.py)
- [x] Hedera’s public testnet relay returned chain ID 296. The deployment previously completed a read-only fork simulation. [Deployment runbook](DEPLOYMENT.md)
- [x] The default risk curve is 150% through 110%. The committed held-out AUC is 0.9106, which rounds to 0.911. The dataset provenance marks the training data synthetic. The Aave v3 Dune query is present and has never been executed for this model. [RiskParams](../contracts/src/RiskParams.sol) · [Model report](../model/artifacts/model_report.json) · [Dune query](../model/dune_queries.sql)

## Discrepancies to keep out of the entry

- **Test totals.** The README’s 104 Solidity and 80 Python figures document the original baseline. The Sentinel verification run passed 117 Solidity, 83 Python and 3 TypeScript tests. Use the baseline and Sentinel counts with their corresponding scope.
- **Model table.** The legacy README reports training AUC 0.9296, while the committed report gives 0.9295. The held-out AUC rounds to 0.911 in both places. The original protocol section is preserved for continuity. Cite held-out AUC in the entry.
- **Prize amount and eligibility.** $15,000 is Hedera’s total pool. The applicable Smartest DeFi Agent category totals $7,000. The category requires an AI-selected DeFi action executed on Hedera testnet or mainnet. Anvil execution and a Hedera fork simulation leave that requirement pending. [Hedera prize requirements](https://ethglobal.com/events/agenticmarkets/prizes)
- **Attribution.** The original audit started at `29d3d61`. `f5d5e86` is the later immediate parent of the Sentinel commit and includes pre-event Dune documentation and query updates. Use [the Sentinel commit diff](https://github.com/ChaitanyaGidwani/Karma/commit/ad1310b) to show event work.

## Submission fields

- [x] **Public GitHub repository.** [ChaitanyaGidwani/Karma](https://github.com/ChaitanyaGidwani/Karma)
- [x] **Public dashboard URL.** Verified signed-out on desktop and mobile. The public page replays the actual Anvil result. [Anvil rehearsal dashboard](https://karma-sentinel.vercel.app/rehearsal)
- [ ] **Hedera contract addresses and deployment receipts.** Pending. This entry uses Anvil evidence by the operator’s choice. The live path requires a funded testnet deployer and explicit approval before key use or broadcast. Publish the address book only after verifying deployment receipts and bytecode.
- [ ] **Hedera repayment hash and HashScan link.** Pending a borrower grant, funded executor, an eligible at-risk position and a successful agent-selected repayment on chain 296.
- [ ] **Demo video URL.** Record the [two-to-three-minute demo](ETHGLOBAL_DEMO_SCRIPT.md), upload it and paste its public link.
- [x] **Public README.** The submission branch has the event attribution section, setup steps and hosted replay link. [Submission branch](https://github.com/ChaitanyaGidwani/Karma/tree/codex/ethglobal-submission#readme)
- [ ] **Submit the entry.** Pick the extension/continuity track and enter the evidence available by the deadline. Leave the Hedera action pending if the actual transaction is unavailable.

## Submission description

Karma Sentinel watches a borrower’s collateral and uses an AI model to decide whether a capped repayment can move the loan away from liquidation. The borrower authorizes spending on chain and the dashboard shows the decision and the receipt-confirmed change in collateralization. The verified Anvil rehearsal repaid about 83.97 kUSDC and moved the ratio from 119.99% to 130.99%.
