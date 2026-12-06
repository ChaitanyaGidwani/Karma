# Karma Sentinel · ETHGlobal demo

Record the archived Anvil run unless a real Hedera repayment is confirmed before recording. The archive contains the worker’s Qwen decision and the receipt-derived ratios. The transaction’s chain was ephemeral and its local hash has no public explorer. For the Hedera version use the position and actual receipt from chain 296. Read the ratios shown by that run.

## Before recording

Open the [verified hosted rehearsal](https://karma-sentinel.vercel.app/rehearsal). For a local recording, start the dashboard from the repository root:

```sh
npm --prefix web ci
npm --prefix web run dev
```

For a local recording, open `http://localhost:3000/rehearsal`. Click **Healthy loan** before beginning so the initial position is visible. In other tabs open the [Sentinel event commit](https://github.com/ChaitanyaGidwani/Karma/commit/ad1310b), the [submission branch README](https://github.com/ChaitanyaGidwani/Karma/tree/codex/ethglobal-submission#readme), and the [Hedera relay docs](https://docs.hedera.com/evm/development/json-rpc).

| Time | Click or show | Say |
|---|---|---|
| 0:00–0:20 | **Healthy loan**. Point to the loan ratio and liquidation threshold. | “A collateralized loan can become liquidatable after a price move. The borrower can give Sentinel permission to repay within a budget while they’re away.” |
| 0:20–0:40 | Click **Price drop**. Point to the test oracle price, current ratio and liquidation threshold. | “This is the recorded Anvil rehearsal. We lowered an owner-published test price and the borrower’s ratio fell below its liquidation boundary.” |
| 0:40–1:00 | Click **Model decision**. Show **REPAY**, its proposed amount, authorization and Qwen’s explanation. | “The contract calculates the amount. Qwen decides whether to accept that quote or hold. The worker checks the borrower’s authorization before sending a repayment.” |
| 1:00–1:20 | Click **Verified repayment**, then **Local receipt details**. | “Sentinel repaid about 83.97 kUSDC. Its event confirmed the ratio improved from 119.99% to 130.99%. The next poll held the position.” |
| 1:20–2:15 | Show the Hedera relay docs and the deployment section in the README. If a live action exists, open its HashScan receipt instead. | “Fast finality and low fees make small, time-sensitive repayments a good fit for Hedera. The agent moves test value autonomously within the grant. We verified the chain 296 relay and ran a read-only fork deployment simulation. The live Hedera repayment is pending.” If it has since succeeded, give the verified status and show the real receipt. |
| 2:15–2:30 | Show the public repo and event commit. Point to the demo URL if deployed. | “The scoring system, score oracle and lending pool already existed. For Agentic Markets we built the Sentinel contracts, worker, dashboard and Hedera path.” |
| 2:30–3:00 | If time allows, leave the confirmed ratio and event commit visible. | Close with “The borrower sets the limits, and the receipt shows what changed.” |

## Commands for a Hedera take

Only record this variant after the operator approves broadcast and completes the testnet setup in [Deployment](DEPLOYMENT.md). Prepare the borrower’s position and grant in the wallet dashboard. In the recording, switch the wallet to **Hedera Testnet**, open **Borrower protection**, and publish the test oracle price using the owner steps in [the full demo runbook](DEMO_SCRIPT.md). With the agent environment configured, run:

```sh
npm --prefix web run sentinel -- --once
npm --prefix web run sentinel -- --once --execute
```

Run the second command only after the operator confirms the live action. Wait for **VERIFIED** under **Agent activity** and click the real **HashScan** link. Capture the displayed receipt and actual before/after ratios. When the live flow is still pending, use the archived rehearsal in the table.

## Record and submit

Record the browser and narration, upload the video and check its link in a signed-out window. Use the [submission checklist](ETHGLOBAL_SUBMISSION.md) to fill the ETHGlobal dashboard. Deadline is **22:30 IST on 6 December 2026**. [Event details](https://ethglobal.com/events/agenticmarkets/info/details)
