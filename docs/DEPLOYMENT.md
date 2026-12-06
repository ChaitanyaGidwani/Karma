# Deploy and operate Sentinel

## Local verification

Use Foundry with solc 0.8.20, Python with the existing requirements and Node 24.12+ or 26. Node runs TypeScript directly and supplies SQLite. From the repository root:

```sh
git submodule update --init
make venv
npm --prefix web ci
(cd contracts && forge test)
.venv/bin/python -m pytest tests -q
npm --prefix web run test:sentinel
npm --prefix web run typecheck
npm --prefix web run build
```

For a short end-to-end verification run `.venv/bin/python -m pytest -qs tests/test_sentinel_agent.py`. It starts an isolated local node, deploys the normal stack, submits an EIP-712 score, borrows, grants a capped allowance, drops the price and executes the worker. Only the chat-completions endpoint is a test fixture. The test reconciles a previously signed transaction after restart. The node and fixture exit at the end. Tests need loopback socket access.

To repeat the same repayment with a real locally installed Ollama model, start Ollama and select its model ID. This command exercises the worker against loopback inference and a temporary Anvil chain. The default test suite continues to use a deterministic fixture.

```sh
SENTINEL_REHEARSAL_MODEL=qwen2.5-coder:14b .venv/bin/python -m pytest -qs tests/test_sentinel_agent.py
```

For an interactive local dashboard run `make model`, start `make anvil`, use `make deploy-local` in a second terminal, then start `make signer-local` and `npm --prefix web run dev` in separate terminals. These legacy Make targets use published Anvil development identities exclusively on localhost. For the worker set `KARMA_CHAIN_ID=31337` and follow the worker setup below with a local gas-funded agent.

## Hedera testnet setup

| Setting | Value |
|---|---|
| Network and chain ID | Hedera Testnet, 296 (0x128) |
| JSON-RPC | https://testnet.hashio.io/api |
| Gas currency | Test HBAR |
| Explorer | https://hashscan.io/testnet |
| Address book | contracts/deployments/296.json after verified broadcast |

Fund an ECDSA EVM account using the [Hedera testnet faucet](https://portal.hedera.com/faucet). Both the borrower and executor need test HBAR for their own transactions. The score signer signs messages off chain. The deployment uses faucet ERC-20 contracts and ordinary Ethereum transactions. Project environment variable names are defined by this repository. [Hedera network settings](https://docs.tokenization-studio.hedera.com/ats/getting-started/quick-start/) · [Hedera JSON-RPC relay](https://docs.hedera.com/evm/development/json-rpc) · [Hedera Foundry examples](https://github.com/hedera-dev/scaffold-hbar/tree/main/packages/foundry)

1. In your local secret manager, set `DEPLOYER_PRIVATE_KEY` and `MODEL_SIGNER_ADDRESS` for the deployment process. Use distinct borrower, executor, deployer and score-signing identities. If using the optional `PROTOCOL_OWNER` transfer, have the recipient accept ownership before changing prices. The deployed Guardian initially gives pause authority to the deployer.
2. Export the public settings below. A private RPC credential belongs only in the server-side URL. The browser RPC setting is public.
3. Simulate first. The default command simulates from Foundry’s default sender address without reading a signing key. Simulated addresses stay out of the address book.

```sh
export KARMA_CHAIN_ID=296
export HEDERA_TESTNET_RPC_URL=https://testnet.hashio.io/api
export NEXT_PUBLIC_CHAIN_ID=296
export NEXT_PUBLIC_HEDERA_TESTNET_RPC_URL=https://testnet.hashio.io/api
.venv/bin/python scripts/deploy_hedera.py
```

4. Review the simulation and fees. When the human operator approves the live deployment, run the command below and confirm the named wallet in its prompt. Foundry uses serial legacy transactions. Successful creation receipts, bytecode and configuration transaction receipts must be present before the script promotes the staged book. If final verification fails after submission, inspect Foundry's broadcast record and run `--verify-only` after the relay has indexed the receipts. Avoid launching a fresh deployment to retry verification.

```sh
.venv/bin/python scripts/deploy_hedera.py --broadcast
make web-sync
```

The verified address book includes deployment hashes and a HashScan receipt link for each named contract. Open those links and confirm the testnet creations before sharing the file. No addresses or hashes from a local simulation qualify as Hedera evidence.

5. Run `make model` if the model artifact is missing. In the signer terminal, set `KARMA_CHAIN_ID=296` and only the matching `MODEL_SIGNER_PRIVATE_KEY`, then run `make signer` from the repository root. In the web terminal set `NEXT_PUBLIC_CHAIN_ID=296` and run `npm --prefix web run dev`. The dashboard and signer default to localhost ports 3000 and 8000. Build-time NEXT_PUBLIC values must be set before a production build.
6. Connect the borrower wallet. Request a signed score and submit it using Verification. Under Position, mint faucet collateral, approve the pool, deposit 1 kWETH and borrow 1,000 kUSDC at the initial published $2,000 collateral price. Confirm each wallet transaction and wait for its receipt. Borrowing places test kUSDC in the wallet that will authorize repayment.
7. Under Spending permission enter the agent's **public EVM address**, a 350 kUSDC per-action cap, a 400 kUSDC grant and a future expiry. Approve kUSDC for Sentinel and enable the grant. The two wallet confirmations grant separate permissions. Disable invalidates the grant. The wallet can also revoke its ERC-20 allowance.

## Worker setup

Set `SENTINEL_BORROWER` to the public wallet from step 6. A dry run requires no transaction key. With no model configured it explicitly reports a rules preview. For inference, set `SENTINEL_MODEL` to a model available to your provider and set `SENTINEL_MODEL_KEY` if required. The default endpoint is OpenAI chat completions. Set `SENTINEL_MODEL_URL` for another compatible HTTPS or local loopback endpoint. The model must accept JSON-object response format. Neither a signer key nor borrower wallet credentials are model inputs.

```sh
npm --prefix web run sentinel -- --once
```

For execution, supply only the dedicated gas-funded `SENTINEL_AGENT_KEY` to the worker. Confirm the borrower, controller, grant and expected action with the operator before starting an executing worker. Use `--once` for one cycle or omit it for continuous monitoring. The default polling interval is 15 seconds. A live provider is required for execution.

```sh
export SENTINEL_POLL_SECONDS=15
npm --prefix web run sentinel -- --once --execute
```

The worker and Next server default to the same SQLite file under `web/.sentinel/` when launched via these commands. If running in separate directories set the same absolute `SENTINEL_DB` for both. The worker has sole signing authority. Keep the journal private because an outstanding signed intent can be relayed. The web process only needs the read-side data and public settings. Use dedicated, durable local storage for this demo.

Read the DEMO_SCRIPT for the test price update and evidence capture. A stale price, expired grant, insufficient allowance, unavailable model or cleared loan should appear as a hold. A missing or incompatible oracle makes preview fail. For a pending hash, check the relay and explorer and resume the worker with its existing journal.

## Host the rehearsal dashboard on Vercel

The recorded `/rehearsal` page builds from the archived Anvil worker journal. It needs no environment variables, wallet, signer, or database and does not run the agent. The [public deployment](https://karma-sentinel.vercel.app/rehearsal) was verified in a signed-out browser. To publish a new deployment, use the Next.js preset with root directory `web`, Node.js 24.x, install command `npm ci`, and build command `npm run build`. If the Vercel CLI is already authenticated, run `vercel --cwd web --prod` and verify the generated URL’s `/rehearsal` page directly.

For a live Hedera wallet dashboard, first generate the bindings with `make web-sync` from the verified address book. Set `NEXT_PUBLIC_CHAIN_ID=296`, `NEXT_PUBLIC_HEDERA_TESTNET_RPC_URL=https://testnet.hashio.io/api` and `NEXT_PUBLIC_SIGNER_URL` to a reachable signer service. Set the signer’s `KARMA_CORS_ORIGINS` to the dashboard origin. The agent and signer run separately with secrets stored server-side. The live dashboard’s local SQLite journal requires a shared persistent filesystem with the worker, which Vercel Functions do not provide. Use a single persistent host for the web process and worker, or add an external journal backend before enabling a Vercel live activity feed. [Vercel runtime filesystem](https://vercel.com/docs/functions/runtimes)
