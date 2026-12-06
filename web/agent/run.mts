import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { createPublicClient, encodeFunctionData, getAddress, http, keccak256,
  parseEventLogs, TransactionReceiptNotFoundError, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { foundry, hederaTestnet } from "viem/chains";
import { sentinelAbi } from "../src/generated/abis.ts";
import { decide, infer } from "./decision.mts";
import { Journal } from "../src/lib/sentinelJournal.ts";
import { gates, json, riskNames, scopeOf, type Entry } from "../src/lib/sentinel.ts";

export async function worker(options: { execute: boolean; once: boolean }) {
  const chainId = Number(process.env.KARMA_CHAIN_ID ?? 296);
  if (![296, 31337].includes(chainId)) throw new Error("Select Hedera testnet or local Anvil");
  const chain = chainId === 296 ? hederaTestnet : foundry;
  const rpc = process.env.SENTINEL_RPC_URL ?? (chainId === 296 ? process.env.HEDERA_TESTNET_RPC_URL : undefined) ?? chain.rpcUrls.default.http[0];
  if (chainId === 31337 && !["localhost", "127.0.0.1", "[::1]"].includes(new URL(rpc).hostname))
    throw new Error("Anvil mode requires loopback");
  const publicClient = createPublicClient({ chain, transport: http(rpc), cacheTime: 0 });
  if (await publicClient.getChainId() !== chainId) throw new Error("Unexpected RPC chain ID");
  const file = process.env.SENTINEL_DEPLOYMENT ?? new URL(`../../contracts/deployments/${chainId}.json`, import.meta.url);
  const book = JSON.parse(readFileSync(file, "utf8"));
  if (Number(book.chainId) !== chainId) throw new Error("Unexpected deployment chain ID");
  const controller = getAddress(book.Sentinel);
  const borrower = getAddress(process.env.SENTINEL_BORROWER ?? "");
  const contract = { address: controller, abi: sentinelAbi } as const;
  for (const [fn, expected] of [["pool", book.LendingPool], ["token", book.debtAsset]] as const) {
    const actual = await publicClient.readContract({ ...contract, functionName: fn });
    if (getAddress(actual) !== getAddress(expected)) throw new Error("Deployment binding mismatch");
  }
  const poll = Number(process.env.SENTINEL_POLL_SECONDS ?? 15);
  if (!Number.isFinite(poll) || poll < 1) throw new Error("Polling interval must be at least one second");
  let account: ReturnType<typeof privateKeyToAccount> | undefined;
  if (options.execute) {
    try {
      account = privateKeyToAccount(process.env.SENTINEL_AGENT_KEY as Hex);
    } catch {
      throw new Error("Execution requires a valid SENTINEL_AGENT_KEY in the worker environment");
    }
  }
  if (options.execute && !process.env.SENTINEL_MODEL) throw new Error("Execution requires a configured decision model");
  const scope = scopeOf(chainId, controller, borrower);
  const journal = new Journal();
  const report = (entry: Entry) => console.log(json(entry));

  async function settle() {
    const row = journal.pending(scope);
    if (!row) return false;
    const entry: Entry = JSON.parse(row.payload);
    const hash = keccak256(row.raw);
    let receipt;
    try {
      receipt = await publicClient.getTransactionReceipt({ hash });
    } catch (error) {
      if (!(error instanceof TransactionReceiptNotFoundError)) throw error;
      if (!options.execute) { report(entry); return true; }
      // Re-broadcast the exact signed bytes. An ambiguous relay response can never create a new payment.
      try { await publicClient.sendRawTransaction({ serializedTransaction: row.raw }); }
      catch { /* Already-known and timeout responses both require receipt reconciliation. */ }
      receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 30000, pollingInterval: 1000 });
    }
    entry.receiptBlock = String(receipt.blockNumber);
    entry.status = "REVERTED";
    if (receipt.status === "success") {
      const logs = parseEventLogs({ abi: sentinelAbi, eventName: "Protected", logs: receipt.logs });
      const event = logs.find(log => getAddress(log.address) === controller && getAddress(log.args.borrower) === borrower
        && log.args.nonce === BigInt(entry.nonce) && log.args.observation === entry.observation && log.args.amount === BigInt(entry.amount));
      entry.status = "UNVERIFIED";
      if (event && event.args.afterBps > event.args.beforeBps) {
        entry.actualBefore = String(event.args.beforeBps);
        entry.actualAfter = String(event.args.afterBps);
        entry.status = "VERIFIED";
      }
    }
    journal.finish(row.id, entry);
    report(entry);
    return true;
  }

  async function tick() {
    if (await settle()) return;
    const block = await publicClient.getBlockNumber();
    const q = await publicClient.readContract({ ...contract, functionName: "preview", args: [borrower], blockNumber: block });
    const decisionId = [q.metrics.observation, q.policy.nonce].join("/");
    const state = [decisionId, q.gate, q.metrics.risk, q.metrics.ratioBps, q.metrics.liquidationBps,
      q.metrics.borrowBps, q.amount, q.available, q.metrics.fresh, options.execute, process.env.SENTINEL_MODEL].join("/");
    const previous = journal.lookup(scope, state) ?? journal.lookup(scope, decisionId + "/execute");
    if (previous) { if (options.once) report(previous); return; }
    const choice = await decide(q, process.env.SENTINEL_MODEL ? infer : undefined);
    const entry: Entry = {
      at: new Date().toISOString(), block: String(block), chain: chainId, controller, borrower, ...choice,
      source: choice.source === "model" ? `model · ${process.env.SENTINEL_MODEL}` : choice.source,
      status: choice.action === "HOLD" ? "HELD" : "DRY_RUN", gate: gates[q.gate] ?? "Unknown",
      risk: riskNames[q.metrics.risk] ?? "Unknown", amount: String(choice.action === "REPAY" ? q.amount : 0n), ratio: String(q.metrics.ratioBps),
      expected: String(choice.action === "REPAY" ? q.afterBps : q.metrics.ratioBps),
      debt: String(q.metrics.debt), collateral: String(q.metrics.collateral), fresh: q.metrics.fresh,
      collateralUsd: String(q.metrics.collateralUsd), borrowBps: String(q.metrics.borrowBps),
      distanceBps: String(q.metrics.distanceBps), collateralPrice: String(q.metrics.collateralPrice),
      debtPrice: String(q.metrics.debtPrice), collateralUpdated: String(q.metrics.collateralUpdated),
      debtUpdated: String(q.metrics.debtUpdated), agent: q.policy.agent, debtToken: book.debtAsset,
      liquidation: String(q.metrics.liquidationBps), perAction: String(q.policy.perAction),
      budget: String(q.policy.budget), spent: String(q.policy.spent), available: String(q.available),
      expires: String(q.policy.expires), nonce: String(q.policy.nonce), observation: q.metrics.observation,
    };
    if (choice.action === "HOLD") {
      const fingerprint = choice.source === "model unavailable" ? state + "/unavailable" : state;
      if (journal.save(scope, fingerprint, entry) || options.once) report(entry);
      return;
    }
    if (account && account.address !== getAddress(q.policy.agent)) {
      entry.status = "BLOCKED"; entry.rationale = "The worker key differs from the authorized agent.";
      journal.save(scope, decisionId + "/wrong-agent", entry); report(entry); return;
    }
    const call = { ...contract, functionName: "execute", args: [borrower, q.policy.nonce, q.metrics.observation, q.amount] } as const;
    try {
      await publicClient.simulateContract({ ...call, account: q.policy.agent });
    } catch {
      entry.status = "VALIDATION_FAILED";
      entry.rationale = "The execution simulation failed. The worker will read a new quote before retrying.";
      if (journal.save(scope, state + "/simulation", entry) || options.once) report(entry);
      return;
    }
    if (!account || choice.source !== "model") {
      if (journal.save(scope, state, entry) || options.once) report(entry);
      return;
    }
    const data = encodeFunctionData(call);
    const [nonce, estimate, gasPrice] = await Promise.all([
      publicClient.getTransactionCount({ address: account.address, blockTag: "pending" }),
      publicClient.estimateGas({ account: account.address, to: controller, data }),
      publicClient.getGasPrice(),
    ]);
    const raw = await account.signTransaction({ chainId, nonce, gas: estimate * 13n / 10n,
      gasPrice, to: controller, data, type: "legacy" });
    entry.status = "PENDING";
    entry.hash = keccak256(raw);
    if (journal.save(scope, decisionId + "/execute", entry, raw)) report(entry);
    await settle();
  }
  try {
    do {
      try { await tick(); }
      catch (err) {
        // RPC error objects may contain URLs, request bodies or signed bytes.
        console.error(json({ status: "ERROR", at: new Date().toISOString(), error: err instanceof Error ? err.name : "UnknownError" }));
        if (options.once) throw new Error("Sentinel cycle failed. Inspect chain, policy and pending receipt.");
      }
      if (!options.once) await sleep(poll * 1000);
    } while (!options.once);
  } finally { journal.db.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  worker({ execute: process.argv.includes("--execute"), once: process.argv.includes("--once") })
    .catch(error => { console.error(error.shortMessage ?? error.message); process.exitCode = 1; });
}
