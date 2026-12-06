"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { formatUnits } from "@/lib/format";
import { RatioChart } from "./RatioChart";
import record from "./record.json";
import styles from "./rehearsal.module.css";

const { opening, proposal, repayment } = record;
const nextLabels = ["See the price drop", "Review the model decision", "See the repayment"];
const guidance = [
  "This loan begins with more collateral than the pool requires. Follow the price drop to see what changes.",
  "The loan fell below the liquidation threshold. Sentinel checks how much the borrower has permitted it to repay.",
  "The proposed repayment fits the borrower’s limit. See what the recorded transaction changed.",
  "The repayment moved this loan back above its liquidation threshold. Open the receipt below to see the confirmed result.",
];
const steps = [
  { label: "Healthy loan", time: opening.at, status: "Healthy" },
  { label: "Price drop", time: proposal.at, status: "Liquidatable" },
  { label: "Model decision", time: proposal.at, status: "Liquidatable" },
  { label: "Verified repayment", time: repayment.at, status: "Recovered" },
] as const;

const percent = (value: string) => `${formatUnits(BigInt(value), 2)}%`;
const price = (value: string) => `$${formatUnits(BigInt(value), 8)}`;
const series = [opening.ratio, proposal.ratio, repayment.actualAfter].map(value => Number(value) / 100);
const threshold = Number(proposal.liquidation) / 100;
const roundedRepayment = formatUnits((BigInt(repayment.amount) + 5_000n) / 10_000n, 2);
const modelName = repayment.source.replace(/^model · /, "");

function utcTime(value: string) {
  return value.slice(11, 19);
}

export function Rehearsal() {
  const [active, setActive] = useState(3);
  const [copied, setCopied] = useState(false);
  const step = steps[active]!;
  const isRepaid = active === 3;
  const isDecision = active === 2 || isRepaid;
  const observation = active === 0 ? opening : proposal;
  const currentRatio = isRepaid ? repayment.actualAfter : observation.ratio;
  const margin = (Number(currentRatio) - Number(observation.liquidation)) / 100;
  const atRisk = margin < 0;

  useEffect(() => {
    const startGuide = () => { if (window.location.hash === "#start") setActive(0); };
    startGuide();
    window.addEventListener("hashchange", startGuide);
    return () => window.removeEventListener("hashchange", startGuide);
  }, []);

  function selectStep(index: number) {
    setActive(index);
    setCopied(false);
  }

  async function copyReceipt() {
    try {
      await navigator.clipboard.writeText(repayment.hash);
      setCopied(true);
    } catch {
      // The full hash is also selectable inside the receipt.
      setCopied(false);
    }
  }

  return (
    <>
      <nav className={styles.steps} aria-label="Rehearsal steps">
        {steps.map((item, index) => (
          <button key={item.label} type="button" aria-pressed={active === index} onClick={() => selectStep(index)}>
            <span className={styles.stepDot} aria-hidden="true" />
            {item.label}
          </button>
        ))}
      </nav>
      <div className={styles.guide} aria-label="Guided demo" id="start">
        <div aria-live="polite">
          <p className={styles.guideProgress}>{isRepaid ? "Demo outcome" : `Step ${active + 1} of ${steps.length}`}</p>
          <p>{guidance[active]}</p>
        </div>
        <div className={styles.guideActions}>
          {active > 0 && <button type="button" className={styles.back} onClick={() => selectStep(isRepaid ? 0 : active - 1)}>{isRepaid ? "Start again" : "Back"}</button>}
          {isRepaid ? <Link href="/#wallet-setup" className={styles.guideNext}>Wallet setup ↗</Link>
            : <button type="button" className={styles.guideNext} onClick={() => selectStep(active + 1)}>{nextLabels[active]} →</button>}
        </div>
      </div>
      <div className={styles.grid} aria-live="polite">
        <section className={`${styles.card} ${styles.healthCard}`} aria-labelledby="position-health">
          <header className={styles.cardHeader}>
            <h2 id="position-health">Position health</h2>
            <span className={styles.status} data-risk={atRisk ? "critical" : "healthy"}>
              <span aria-hidden="true" />{step.status}
            </span>
          </header>
          <div className={styles.ratio}>
            <span>Collateral ratio</span>
            <strong>{percent(currentRatio)}</strong>
            <small data-risk={atRisk ? "critical" : "healthy"}>
              {Math.abs(margin).toFixed(2)} percentage points {atRisk ? "below" : "above"} liquidation
            </small>
          </div>
          <RatioChart values={series} threshold={threshold} active={active === 3 ? 2 : active === 0 ? 0 : 1} />
          <dl className={styles.metrics}>
            <div><dt><span className={styles.thresholdMark} aria-hidden="true" />Liquidation threshold</dt><dd>{percent(observation.liquidation)}</dd></div>
            <div><dt>Test oracle price</dt><dd>{price(observation.collateralPrice)}</dd></div>
            <div><dt>Recorded at</dt><dd>{utcTime(step.time)} <small>UTC</small></dd></div>
          </dl>
        </section>

        <section className={`${styles.card} ${styles.decisionCard}`} aria-labelledby="agent-decision">
          <header className={styles.cardHeader}>
            <h2 id="agent-decision">Agent decision</h2>
            {isDecision && <span className={styles.model}>{modelName}</span>}
          </header>
          {isDecision ? (
            <>
              <div className={styles.action}>
                <span className={styles.actionLabel}>{isRepaid ? "Repayment executed" : "Repayment proposed"}</span>
                <strong>{roundedRepayment} <small>kUSDC</small></strong>
              </div>
              <dl className={styles.decisionMetrics}>
                {isRepaid ? (
                  <div><dt>Confirmed ratio</dt><dd>{percent(repayment.actualBefore)} <span aria-hidden="true">→</span> {percent(repayment.actualAfter)}</dd></div>
                ) : (
                  <div><dt>Projected ratio</dt><dd>{percent(proposal.expected)}</dd></div>
                )}
                <div><dt>Authorized capacity</dt><dd>{formatUnits(BigInt(proposal.available), 6, 2)} kUSDC</dd></div>
              </dl>
              <details className={styles.rationale} open>
                <summary>Model reasoning</summary>
                <blockquote>{isRepaid ? repayment.rationale : proposal.rationale}</blockquote>
              </details>
              {isRepaid && (
                <details className={styles.receipt}>
                  <summary><span><span className={styles.receiptCheck} aria-hidden="true">✓</span>Verified Anvil receipt</span></summary>
                  <div className={styles.receiptBody}>
                    <p>Chain {record.chainId} · Block {repayment.receiptBlock}</p>
                    <p>Exact repayment {formatUnits(BigInt(repayment.amount), 6, 6)} kUSDC</p>
                    <code>{repayment.hash}</code>
                    <button type="button" onClick={copyReceipt}>{copied ? "Copied" : "Copy hash"}</button>
                  </div>
                </details>
              )}
            </>
          ) : (
            <div className={styles.waiting}>
              <h3>{active === 0 ? "Hold position" : "Risk detected"}</h3>
              <p>{active === 0
                ? "The recorded opening position stayed above its liquidation threshold."
                : "The operator lowered the test oracle price, bringing the ratio below its liquidation threshold."}</p>

            </div>
          )}
        </section>
      </div>
      <footer className={styles.footer}>
        <p>Recorded on a local Anvil chain with test tokens and an operator-set price. Hedera testnet receipts are pending.</p>
        <a href={`https://github.com/ChaitanyaGidwani/Karma/commit/${record.implementation}`}>Implementation on GitHub ↗</a>
      </footer>
    </>
  );
}
