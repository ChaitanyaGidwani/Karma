# Four-minute Sentinel demo

Use a dedicated Hedera testnet deployment. Complete the setup in DEPLOYMENT.md through the borrower grant. The operator publishes manual test prices during this demo. Have the agent and signer ready on chain 296 and the borrower's wallet connected to the dashboard.

| Time | Show | Evidence |
|---|---|---|
| 0:00–0:35 | Introduce the existing Karma credit and lending protocol, then the new Sentinel controller and worker | Baseline SHA, chain ID, real controller address |
| 0:35–1:15 | Show 1 kWETH posted and 1,000 kUSDC borrowed. Show the current score-dependent thresholds, oracle timestamps, agent identity, allowance, caps and expiry | Reads from the borrower and controller |
| 1:15–2:00 | Lower the owner-published collateral price. Inspect the updated risk band and proposed repayment | Latest price, timestamp, actual accrued debt, current and projected ratio |
| 2:00–2:45 | Run the model-enabled dry run. Read its explanation, verify the proposed kUSDC amount and get operator confirmation. Execute one cycle | Worker JSON and on-chain guard checks |
| 2:45–3:40 | Open the verified transaction from Agent activity. Show its borrower, amount, execution-time before/after ratios and confirmed block | HashScan and the Protected and Repaid events |
| 3:40–4:00 | Poll again, then disable protection from the borrower's wallet | Subsequent hold, updated nonce, disabled grant |

## Publish the demo prices

Import the testnet oracle owner's account into an encrypted Cast keystore under the name `karma-demo-owner`. If the deployer retained ownership, use that same testnet identity. From the repository root load the verified addresses and check the chain:

```sh
BOOK=contracts/deployments/296.json
ORACLE=$(jq -r .StaticPriceOracle "$BOOK")
COLLATERAL=$(jq -r .collateralAsset "$BOOK")
DEBT=$(jq -r .debtAsset "$BOOK")
cast chain-id --rpc-url "$HEDERA_TESTNET_RPC_URL"
cast call "$ORACLE" 'priceOf(address)(uint256)' "$COLLATERAL" --rpc-url "$HEDERA_TESTNET_RPC_URL"
```

After human approval of both owner writes, publish $1 for kUSDC and $1,000 for kWETH. These affect every borrower in this demonstration pool. Prices have eight decimals. Check each receipt before the next step.

```sh
cast send "$ORACLE" 'setPrice(address,uint256)' "$DEBT" 100000000 --account karma-demo-owner --rpc-url "$HEDERA_TESTNET_RPC_URL" --legacy
cast send "$ORACLE" 'setPrice(address,uint256)' "$COLLATERAL" 100000000000 --account karma-demo-owner --rpc-url "$HEDERA_TESTNET_RPC_URL" --legacy
npm --prefix web run sentinel -- --once
```

With the documented starting position the price drop crosses the liquidation threshold for every score on the default curve. If the model chooses HOLD, show that choice and its rationale. To demonstrate a successful repayment, a fresh eligible position, model selection of REPAY and operator authorization are required. After operator confirmation run the worker with `--once --execute`. A receipt and matching event change the status to VERIFIED.

Save the verified deployment address book, actual action hash, HashScan URL and recording for submission. The local integration test uses a fixture model and an ephemeral Anvil chain. Its receipt cannot supply this evidence.
