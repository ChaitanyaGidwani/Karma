# Sentinel architecture

The worker polls one borrower on one configured chain. The dashboard reads the same contract quote and a private worker journal through a read-only HTTP endpoint.

```mermaid
flowchart LR
    W[Borrower wallet] -->|authorize, disable| S[Sentinel]
    W -->|bounded allowance| T[Debt token]
    P[LendingPool + current RiskParams] --> Q[Sentinel.preview]
    O[Owner-set test prices and update times] --> Q
    Q --> A[Worker]
    A -->|numeric facts only| M[Bounded decision model]
    M -->|HOLD or REPAY + explanation| A
    A -->|simulate fixed call| S
    A -->|journal signed bytes then submit| S
    S -->|exact allowance and repay| P
    S -->|Protected event| J[Receipt verifier and SQLite journal]
    Q --> D[Next.js dashboard]
    J --> D
```

## Observe and calculate

A block-pinned contract read returns the borrower's deposited collateral, both USD prices (8 decimals), publication times, debt principal in scaled units and the interest-adjusted debt. RiskParams supplies both thresholds for the active score or its conservative fallback.

- USD values use integer division. The current ratio is collateral USD × 10,000 / debt USD. A debt-free position uses the pool's maximum uint256 sentinel.
- CRITICAL means strictly below the liquidation ratio. WARNING spans the liquidation boundary through the borrow requirement, inclusive. Above that band the position is SAFE. Distance is floored at zero.
- The repayment target is the borrow ratio plus 100 bps. The quote inverts the USD valuation floor, then converts the maximum remaining debt to scaled units at the current index. A ceiling division gives the smallest payment that burns sufficient scaled debt. The quote caps that payment by the wallet balance, ERC-20 allowance, per-action limit and unspent grant. A payment must improve the ratio.
- Both prices must have been published within one hour in chain time. Testnet governance can change them. An unsupported replacement feed fails closed. Extreme valuations for which the underlying pool cannot calculate a ratio also prevent execution.

## Propose and validate

For an eligible quote, the worker sends numeric facts to an OpenAI-compatible chat-completions model. The model can accept the quoted repayment or hold. Unexpected keys, tool instructions in place of JSON, bad action types and unavailable inference produce a hold. The rationale is shown as model-authored text. Amount, token, target, beneficiary, nonce and expiry come from code. A keyless rules preview lets an operator inspect sizing before configuring a model.

Before signing, the worker checks the chain, deployed pool and token bindings, designated executor and simulated call. In the transaction, Sentinel reads the current policy and prices again. The borrower is always the funding wallet and debt beneficiary. The agent spends gas from its own account. The controller holds tokens only during the atomic transfer and pool repayment. The test deployment supports its standard ERC-20 debt token.

## Execute, verify and record

Each grant has a monotonically increasing nonce. Authorizing a replacement resets its spending budget and increments that nonce. Disable and successful execution also increment it. The contract consumes a price observation for that wallet, so a still-risky position with a capped repayment waits for a new oracle publication. The protocol pause and borrower disable switch stop agent calls. Direct pool repayment retains its original behavior.

The worker signs one legacy transaction, persists its bytes and hash before sending, then reconciles the receipt. A restart retries the identical bytes. For a given borrower and controller, SQLite permits one outstanding transaction. A successful receipt must include the expected controller's Protected event matching borrower, nonce, observation, amount and an improved ratio. The event carries both ratios from inside the transaction. A projection can differ by a basis point as interest accrues between observation and execution.

The local journal records held decisions, previews, failed validation, pending transactions and outcomes. The HTTP endpoint exposes up to 100 entries for a known deployment and wallet, excluding signed bytes. It assumes a local, single-operator demo. Keep the worker key dedicated to that worker. If the relay cannot resolve a pending hash, the worker keeps reconciling it. Reverted submissions for the same decision wait for a new observation or grant. Journal evidence is operator-controlled. Receipts and contract events independently verify spending.
