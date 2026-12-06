# Karma baseline audit

The clean starting checkout was `29d3d6114446ce58b314eb127775360c4be0429d` (2026-08-21). This is the pre-Sentinel reference for attribution. No repository-specific AGENTS.md was present. Existing build, model, tests, signer, deployment, binding generation and Next.js paths were inspected before implementation.

| Baseline check | Result |
|---|---|
| Foundry 1.7.1 Homebrew, forge-std v1.16.2, solc 0.8.20, Paris EVM, optimizer 200 | Build succeeded, 104 Solidity tests passed |
| Existing Python environment | 80 tests passed |
| Next.js 16.3.1 and TypeScript | Typecheck passed. Production build passed with network access for IBM Plex fonts. |

## Reusable protocol behavior

- The pool holds one collateral token and one debt token. Each USD valuation floors raw balance times 8-decimal price divided by the token unit. Debt rounds scaled principal times the current interest index up. Partial repayment burns scaled units rounded down. A full payoff clears all scaled debt.
- Borrowing requires a valid signed score. Position checks use the worst curve point after expiration or model retirement. Liquidation requires a ratio strictly below the governed liquidation threshold. Distance saturates at zero. The 50% close factor applies to liquidation, independently of voluntary repayment.
- Collateral deposits credit the caller. Repayment already supports an arbitrary beneficiary, but charges the caller. A worker cannot debit a borrower on the strength of a pool allowance alone. A borrower-scoped controller can use a separate debt-token allowance and call ordinary repay. Existing manual repayment remains available during a pause.
- Guardian owns governance through a two-step transfer. Listed guardians may pause, only the owner can resume. ScoreOracle verifies domain, signer, low-s, v, expiry, model version, score bounds and per-wallet nonce on submission. Signer removal affects future submissions. Existing tests cover cross-language signatures and domain binding.
- The Python pipeline, synthetic bootstrap training and FastAPI signer remain the credit system. The frontend already handles wallets, submitting attestations, faucet collateral and borrowing. No prior autonomous worker, spending policy, oracle timestamps, or receipt journal were present.
- Deploy.s.sol configures test ERC-20s and an owner-published price oracle, seeds liquidity, and generates per-chain address metadata. The original sync script copied these into the web build. Original network choices were Anvil and Sepolia. The initial checkout had a local address book only.

## Hedera and execution decisions

Paris bytecode uses ordinary EVM calls and secp256k1 recovery. Test tokens are deployed ERC-20s. No HTS association or native-asset repayment is required. The EIP-712 domain must bind to chain 296 and the actual ScoreOracle. Use a funded ECDSA EVM account, HBAR for fees, and a Hedera relay. Testnet execution is a separate verification step from local EVM compatibility. [Hedera JSON-RPC relay](https://docs.hedera.com/evm/development/json-rpc)

A new deployment of the test price oracle can timestamp both prices. Legacy feeds lacking timestamps cannot authorize Sentinel spending. The first vertical slice observes one borrower, sizes a debt repayment, enforces the borrower's grant on chain and records the confirmed ratio change. No funded deployer or agent credential was configured at audit time.
