"use client";

import { useState } from "react";

import { formatUnits } from "@/lib/format";
import record from "./record.json";
import styles from "./rehearsal.module.css";

const steps = [
  { label: "Healthy loan", detail: "Sentinel held while the loan was above its liquidation threshold." },
  { label: "Price drop", detail: "The operator lowered the test oracle price. The loan crossed its score-dependent liquidation threshold." },
  { label: "Model decision", detail: "The model evaluated the repayment quoted by Sentinel. Its decision and rationale were recorded before broadcast." },
  { label: "Verified repayment", detail: "The worker matched the successful receipt to Sentinel’s repayment event. The next poll held the position." },
] as const;

const { opening, proposal, repayment, followUp } = record;
const percent = (value: string) => `${formatUnits(BigInt(value), 2)}%`;
const debtAmount = (value: string) => `${formatUnits(BigInt(value), 6, 6)} kUSDC`;
const price = (value: string) => `$${formatUnits(BigInt(value), 8)}`;

export function Rehearsal() {
  const [active, setActive] = useState(3);
  const step = steps[active]!;
  const recordAtStep = active === 0 ? opening : proposal;
  const currentRatio = active === 3 ? repayment.actualAfter : recordAtStep.ratio;
  const status = active === 3 ? followUp.risk : recordAtStep.risk;
  return (
    <>
      <nav className={styles.steps} aria-label="Rehearsal steps">
        {steps.map((item, index) => (
          <button key={item.label} type="button" aria-pressed={active === index} onClick={() => setActive(index)}>
            {item.label}
          </button>
        ))}
      </nav>
      <section aria-live="polite" aria-atomic="true">
        <div className={styles.metrics}>
          <div><small>Collateral ratio</small><strong>{percent(currentRatio)}</strong></div>
          <div><small>Liquidation threshold</small><strong>{percent(recordAtStep.liquidation)}</strong></div>
          <div><small>Test oracle price</small><strong>{price(recordAtStep.collateralPrice)}</strong></div>
          <div><small>Position status</small><strong data-risk={status}>{status}</strong></div>
        </div>
        <article className={styles.event}>
          <h2>{step.label}</h2>
          <p>{step.detail}</p>
          {active === 2 && (
            <>
              <p className={styles.action}>Proposed {proposal.action} · {debtAmount(proposal.amount)}</p>
              <p>Projected ratio {percent(proposal.expected)} · Authorized capacity {debtAmount(proposal.available)}</p>
              <blockquote>{proposal.rationale}<cite>{proposal.source}</cite></blockquote>
            </>
          )}
          {active === 3 && (
            <>
              <p className={styles.action}>Executed {repayment.action} · {debtAmount(repayment.amount)}</p>
              <p>Confirmed ratio <b>{percent(repayment.actualBefore)} → {percent(repayment.actualAfter)}</b></p>
              <blockquote>{repayment.rationale}<cite>{repayment.source}</cite></blockquote>
              <details>
                <summary>Local receipt details</summary>
                <p>Chain {record.chainId} · Block {repayment.receiptBlock} · Transaction hash</p>
                <code>{repayment.hash}</code>
              </details>
            </>
          )}
        </article>
      </section>
      <footer className={styles.footer}>
        <p>Recorded on {record.network} using faucet tokens and an operator-set price. This read-only replay uses the archived worker journal. The local chain has been torn down. Hedera testnet receipts are pending.</p>
        <a href={`https://github.com/ChaitanyaGidwani/Karma/commit/${record.implementation}`}>Sentinel event commit ↗</a>
      </footer>
    </>
  );
}
