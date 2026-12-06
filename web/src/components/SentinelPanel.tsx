"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAccount, usePublicClient, useReadContract, useWriteContract } from "wagmi";
import { getAddress, isAddress, maxUint256, parseUnits, zeroAddress, type Address, type Hash } from "viem";
import { sentinelAbi, faucettokenAbi } from "@/generated/abis";
import { useDeployment } from "@/lib/karma";
import { isUserRejection } from "@/lib/errors";
import { chainName, explorerTxUrl } from "@/lib/chains";
import { formatUnits, truncateAddress, formatTimestamp } from "@/lib/format";
import { gates, riskNames, type Entry } from "@/lib/sentinel";
import { Button } from "./Primitives";
import styles from "./SentinelPanel.module.css";

function ratio(bps?: bigint) {
  if (bps === undefined) return "—";
  return bps === maxUint256 ? "Debt free" : formatUnits(bps, 2, 2) + "%";
}

function TxLink({ chain, hash }: { chain: number; hash: Hash }) {
  const url = explorerTxUrl(chain, hash);
  return url ? <a href={url} target="_blank" rel="noreferrer">{chain === 296 ? "HashScan" : "Explorer"} ↗ {truncateAddress(hash)}</a>
    : <code title={hash}>{truncateAddress(hash, 12, 8)}</code>;
}

export function SentinelPanel({ embedded = false }: { embedded?: boolean }) {
  const { address, chainId: walletChain } = useAccount();
  const { deployment, chainId } = useDeployment();
  return <Monitor key={[chainId, address, deployment?.Sentinel].join("/")} borrower={address}
    controller={deployment?.Sentinel} token={deployment?.debtAsset} chain={chainId} matches={walletChain === chainId} embedded={embedded} />;
}

function Monitor({ borrower, controller, token, chain, matches, embedded }: {
  borrower?: Address; controller?: Address; token?: Address; chain: number; matches: boolean; embedded: boolean
}) {
  const [agent, setAgent] = useState(process.env.NEXT_PUBLIC_SENTINEL_AGENT_ADDRESS ?? "");
  const [limit, setLimit] = useState("");
  const [budget, setBudget] = useState("");
  const [duration, setDuration] = useState("24");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [hash, setHash] = useState<Hash>();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const ready = Boolean(borrower && controller && token && matches);
  const quote = useReadContract({ address: controller, abi: sentinelAbi, functionName: "preview",
    args: borrower ? [borrower] : undefined, query: { enabled: ready, refetchInterval: 6000 } });
  const allowance = useReadContract({ address: token, abi: faucettokenAbi, functionName: "allowance",
    args: borrower && controller ? [borrower, controller] : undefined, query: { enabled: ready, refetchInterval: 6000 } });
  const history = useQuery<Entry[]>({ queryKey: ["sentinel", chain, borrower, controller], enabled: ready, refetchInterval: 4000,
    queryFn: async () => {
      const res = await fetch(`/api/sentinel?chain=${chain}&wallet=${borrower}`, { cache: "no-store" });
      if (!res.ok) throw new Error("Decision journal unavailable");
      return res.json();
    } });
  const budgetIsValid = /^\d+(\.\d{1,6})?$/.test(budget) && parseUnits(budget, 6) > 0n;
  const limitIsValid = /^\d+(\.\d{1,6})?$/.test(limit) && parseUnits(limit, 6) > 0n;
  const formReady = budgetIsValid && limitIsValid && isAddress(agent) && agent.toLowerCase() !== zeroAddress
    && parseUnits(limit, 6) <= parseUnits(budget, 6);
  const hasAllowance = budgetIsValid && allowance.data !== undefined && allowance.data >= parseUnits(budget, 6);
  const q = quote.data;
  const hasGrant = q && q.policy.agent !== zeroAddress;
  const expired = hasGrant && q.policy.expires <= BigInt(Math.floor(Date.now() / 1000));
  const p = q?.metrics;
  const risk = p ? riskNames[p.risk] : undefined;
  const gate = q ? gates[q.gate] : undefined;
  const empty = !borrower ? "Connect the borrower wallet to inspect its position." : !matches ? "Switch to a configured network."
    : !controller ? "This network has no registered Sentinel deployment." : quote.isError ? "Position read failed. Check the RPC and deployment." : "Reading the position…";

  async function change(action: "approve" | "enable" | "disable") {
    if (busy || !ready || !borrower || !token || !controller || !publicClient) return;
    setFeedback("Confirm when your wallet opens."); setHash(undefined); setBusy(true);
    let tx: Hash | undefined;
    try {
      const context = { chainId: publicClient.chain.id, account: borrower };
      if (action === "disable") {
        tx = await writeContractAsync({ ...context, address: controller, abi: sentinelAbi, functionName: "disable" });
      } else {
        if (!/^\d+(\.\d{1,6})?$/.test(budget) || parseUnits(budget, 6) <= 0n) throw new Error("Enter a positive budget with up to six decimal places.");
        const total = parseUnits(budget, 6);
        if (action === "approve") {
          tx = await writeContractAsync({ ...context, address: token, abi: faucettokenAbi, functionName: "approve", args: [controller, total] });
        } else {
          if (!isAddress(agent) || agent === zeroAddress) throw new Error("Enter the agent’s EVM address.");
          if (!/^\d+(\.\d{1,6})?$/.test(limit)) throw new Error("Enter the per-action limit in kUSDC.");
          const cap = parseUnits(limit, 6);
          if (cap <= 0n || cap > total) throw new Error("The action limit must be positive and within the budget.");
          if (!hasAllowance) throw new Error("Approve the repayment budget before enabling permission.");
          const block = await publicClient.getBlock();
          const until = block.timestamp + BigInt(duration) * 3600n;
          tx = await writeContractAsync({ ...context, address: controller, abi: sentinelAbi, functionName: "authorize",
            args: [getAddress(agent), cap, total, until] });
        }
      }
      setHash(tx); setFeedback("Awaiting receipt…");
      const receipt = await publicClient.waitForTransactionReceipt({ hash: tx, timeout: 90_000 });
      setFeedback(receipt.status === "success" ? "Confirmed on chain." : "Transaction reverted.");
      await Promise.all([quote.refetch(), allowance.refetch()]);
    } catch (error) {
      setFeedback(tx ? "The transaction was sent. Check your wallet activity before retrying."
        : isUserRejection(error) ? "You cancelled in your wallet. You can try again when ready."
          : error instanceof Error ? error.message.split("\n")[0]! : "Transaction failed.");
    }
    finally { setBusy(false); }
  }

  return <section id="sentinel" className={`${styles.monitor} ${embedded ? styles.embedded : ""}`}>
    {embedded ? (
      <p className={styles.protectionSummary}>Allow a designated agent to repay this loan within a budget you choose. You can disable its permission at any time.</p>
    ) : (
      <>
        <div className={styles.heading}><div><div className={styles.network}>{chainName(chain)} / Borrower protection</div>
          <h1>Karma Sentinel</h1></div><span className={styles.state} data-risk={risk}>{risk ?? "Awaiting position"}</span></div>
        <div className={styles.rehearsal}><Link href="/rehearsal#start">Replay the recorded Anvil repayment ↗</Link></div>
      </>
    )}
    <div className={styles.metrics}>
      <div><small>Collateral ratio</small><strong>{ratio(p?.ratioBps)}</strong></div>
      <div><small>Liquidation threshold</small><strong>{ratio(p?.liquidationBps)}</strong></div>
      <div><small>Debt · kUSDC</small><strong>{formatUnits(p?.debt, 6)}</strong></div>
      <div><small>Collateral · kWETH</small><strong>{formatUnits(p?.collateral, 18, 4)}</strong></div>
    </div>
    <div className={styles.signal} aria-live="polite">{q && p ? <>
      <b>{gate}</b> · {p.debt === 0n ? "No outstanding debt" : p.ratioBps < p.liquidationBps ? "Below the liquidation threshold" : `${formatUnits(p.distanceBps, 2)} percentage points above liquidation`}
      <p>Owner-published testnet oracle · {p.fresh ? "Fresh" : "Stale"}<br/>
        kWETH ${formatUnits(p.collateralPrice, 8)} at {formatTimestamp(Number(p.collateralUpdated))} ·
        kUSDC ${formatUnits(p.debtPrice, 8)} at {formatTimestamp(Number(p.debtUpdated))}</p>
      {q.amount > 0n && <p>Proposed repayment <b>{formatUnits(q.amount, 6, 6)} kUSDC</b> · Projected ratio {ratio(q.afterBps)}<br/>Controller <code>{controller}</code> · Borrower <code>{borrower}</code></p>}
    </> : empty}</div>
    <div className={styles.columns}>
      <section><h2>Spending permission</h2>
        {q && <p className={styles.note}>
          <strong>{hasGrant ? expired ? "Permission expired" : "Repayment permission enabled" : "Repayment permission off"}</strong>
          {hasGrant && <><br/>Agent {truncateAddress(q.policy.agent)} · Ends {formatTimestamp(Number(q.policy.expires))}
            <br/>Spent {formatUnits(q.policy.spent, 6, 6)} of {formatUnits(q.policy.budget, 6)} kUSDC</>}
          <br/>Approved allowance {formatUnits(allowance.data, 6, 6)} kUSDC
        </p>}
        <fieldset disabled={!ready || busy}>
          <label>Agent wallet address<input placeholder="0x…" value={agent} onChange={e => setAgent(e.target.value)} aria-describedby="agent-wallet-help"/></label>
          <p id="agent-wallet-help">Use the address provided by whoever runs the Sentinel agent.</p>
          <div className={styles.pair}>
            <label>Limit per repayment · kUSDC<input inputMode="decimal" value={limit} onChange={e => setLimit(e.target.value)} /></label>
            <label>Total budget · kUSDC<input inputMode="decimal" value={budget} onChange={e => setBudget(e.target.value)} /></label>
          </div>
          <label>Permission duration<select value={duration} onChange={e => setDuration(e.target.value)}>
            <option value="1">1 hour</option><option value="24">24 hours</option><option value="168">7 days</option>
          </select></label>
          <p>{!formReady ? "Enter an agent address and positive limits. The limit per repayment must fit within the total budget."
            : hasAllowance ? "Now confirm the agent’s repayment permission in your wallet."
              : "First approve the total amount. Then confirm the permission in a separate wallet prompt."}
            {hasGrant && " A new permission replaces the current spending budget."}</p>
          <Button variant="primary" disabled={!formReady || allowance.data === undefined} onClick={() => change(hasAllowance ? "enable" : "approve")}>
            {busy ? "Waiting for confirmation…" : hasAllowance ? "Enable repayment permission" : "Approve repayment budget"}
          </Button>
        </fieldset>
        {hasGrant && <div className={styles.actions}>
          <Button variant="danger" disabled={busy} onClick={() => change("disable")}>Disable repayment permission</Button>
        </div>}
        <div role="status">{feedback} {hash && <TxLink chain={chain} hash={hash}/>}</div>
      </section>
      <section><h2>Agent activity</h2>{history.isError ? <p>Decision journal unavailable.</p> : history.data?.length ?
        <ol className={styles.timeline}>{history.data.map((e, i) => <li key={e.at + i}>
          <small>{e.status.replace("_", " ")} · {new Date(e.at).toLocaleTimeString()}</small>
          <h3>{e.action === "REPAY" ? `Repay ${formatUnits(BigInt(e.amount), 6, 6)} kUSDC` : "Hold position"}</h3>
          <p>{e.rationale}</p><small>{e.source} · block {e.block}</small>
          {e.actualAfter && <p>Confirmed ratio {ratio(BigInt(e.actualBefore!))} → <b>{ratio(BigInt(e.actualAfter))}</b></p>}
          {e.hash && <TxLink chain={chain} hash={e.hash}/>}
        </li>)}</ol> : <p className={styles.note}>{ready ? "No recorded decisions for this wallet and deployment." : "Connect to a Sentinel deployment to view its decision history."}</p>}</section>
    </div>
  </section>;
}
