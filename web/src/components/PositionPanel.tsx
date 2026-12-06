"use client";

import { useId, useState } from "react";
import { parseUnits } from "viem";
import { useReadContract, useWriteContract } from "wagmi";

import { faucettokenAbi, lendingpoolAbi } from "@/generated/abis";
import { explorerTxUrl } from "@/lib/chains";
import { bpsToPercent, formatUnits } from "@/lib/format";
import type { usePosition } from "@/lib/karma";
import { useWalletTransaction } from "@/lib/useWalletTransaction";
import type { WalletSession } from "@/lib/wagmi";

import styles from "./PositionPanel.module.css";

type Mode = "collateral" | "borrow" | "repay";
const instructions = {
  collateral: "Collateral is the test token you lock to back your loan. The pool can use it to cover debt if your position becomes liquidatable.",
  borrow: "The pool sends test kUSDC to your wallet. Your balance owed can grow as interest accrues.",
  repay: "Repaying uses kUSDC from your wallet and reduces the balance you owe.",
};

function amountInUnits(value: string, decimals: number) {
  if (!new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`).test(value)) return 0n;
  return parseUnits(value, decimals);
}

export function PositionPanel({ session, position, mode }: {
  session: WalletSession; position: ReturnType<typeof usePosition>; mode: Mode
}) {
  const { address, chainId, deployment } = session;
  const collateral = mode === "collateral";
  const repaying = mode === "repay";
  const token = collateral ? deployment.collateralAsset : deployment.debtAsset;
  const decimals = collateral ? 18 : 6;
  const symbol = collateral ? "kWETH" : "kUSDC";
  const balance = useReadContract({ chainId, address: token, abi: faucettokenAbi,
    functionName: "balanceOf", args: [address], query: { enabled: collateral || repaying } });
  const allowance = useReadContract({ chainId, address: token, abi: faucettokenAbi,
    functionName: "allowance", args: [address, deployment.LendingPool], query: { enabled: collateral || repaying } });
  const { writeContractAsync } = useWriteContract();
  const transaction = useWalletTransaction(chainId);
  const amountId = useId();
  const [input, setInput] = useState(collateral ? "1" : "");
  const amount = amountInUnits(input.trim(), decimals);
  const max = mode === "borrow" ? position.maxBorrowable
    : collateral ? balance.data
      : position.debt === undefined || balance.data === undefined ? undefined : position.debt < balance.data ? position.debt : balance.data;
  const mint = collateral && max !== undefined && amount > max;
  const approve = (collateral || repaying) && !mint && allowance.data !== undefined && allowance.data < amount;
  const unavailable = mode === "borrow" ? max === undefined : balance.data === undefined || allowance.data === undefined;
  const aboveMax = !collateral && max !== undefined && amount > max;
  const label = mint ? "Get test collateral" : approve ? (collateral ? "Approve collateral" : "Approve repayment")
    : collateral ? "Deposit collateral" : repaying ? "Repay loan" : "Borrow test kUSDC";

  async function send() {
    if (amount <= 0n || unavailable || aboveMax) return;
    const context = { chainId, account: address };
    await transaction.run(
      () => {
        if (mint) {
          return writeContractAsync({ ...context, address: token, abi: faucettokenAbi, functionName: "drip" });
        }
        if (approve) {
          return writeContractAsync({ ...context, address: token, abi: faucettokenAbi,
            functionName: "approve", args: [deployment.LendingPool, amount] });
        }
        const pool = { ...context, address: deployment.LendingPool, abi: lendingpoolAbi } as const;
        if (collateral) return writeContractAsync({ ...pool, functionName: "depositCollateral", args: [amount] });
        if (repaying) return writeContractAsync({ ...pool, functionName: "repay", args: [address, amount] });
        return writeContractAsync({ ...pool, functionName: "borrow", args: [amount] });
      },
      () => Promise.all([position.refetch(), ...(collateral || repaying ? [balance.refetch(), allowance.refetch()] : [])]),
    );
  }

  const explorer = transaction.hash ? explorerTxUrl(chainId, transaction.hash) : null;
  return (
    <form className={styles.form} onSubmit={event => { event.preventDefault(); void send(); }}>
      <p>{instructions[mode]}</p>
      <div className={styles.amount}>
        <label htmlFor={amountId}>{collateral ? "Collateral to deposit" : repaying ? "Amount to repay" : "Amount to borrow"}</label>
        <div>
          <input id={amountId} value={input} onChange={event => setInput(event.target.value)} placeholder="0.00"
            inputMode="decimal" disabled={transaction.busy} aria-describedby={`${amountId}-hint`} />
          <span>{symbol}</span>
        </div>
      </div>
      <p id={`${amountId}-hint`} className={styles.hint}>
        {unavailable ? "Waiting for your balance or borrowing limit."
          : aboveMax ? `Enter an amount up to ${formatUnits(max, decimals, 6)} ${symbol}.`
            : mode === "borrow" ? `Available to borrow: ${formatUnits(max, decimals, 6)} ${symbol}`
              : mint ? "Get test kWETH before approving the deposit."
                : approve ? "Approval lets the pool use this amount. You will confirm the transfer separately."
                  : `Available: ${formatUnits(max, decimals, 6)} ${symbol}`}
      </p>
      <button className={styles.primary} type="submit" disabled={unavailable || aboveMax || amount <= 0n || transaction.busy}>
        {transaction.busy ? "Waiting for confirmation…" : label}
      </button>
      <p className={styles.feedback} role="status">{transaction.status} {explorer && <a href={explorer} target="_blank" rel="noreferrer">View transaction ↗</a>}</p>
    </form>
  );
}

export function LoanOverview({ position }: { position: ReturnType<typeof usePosition> }) {
  const inDebt = position.debt !== undefined && position.debt > 0n;
  return (
    <dl className={styles.overview}>
      <div><dt>Balance owed</dt><dd>{formatUnits(position.debt, 6)} <small>kUSDC</small></dd></div>
      <div><dt>Collateral deposited</dt><dd>{formatUnits(position.collateral, 18, 4)} <small>kWETH</small></dd></div>
      <div><dt>Collateral ratio</dt><dd>{inDebt ? bpsToPercent(position.ratioBps) : "—"}</dd></div>
      <div><dt>Liquidation status</dt><dd>{position.debt === undefined ? "Checking…" : !inDebt ? "No debt" : position.isLiquidatable ? "At risk" : position.liquidationDistanceBps === 0n ? "At threshold" : "Above threshold"}</dd></div>
    </dl>
  );
}
