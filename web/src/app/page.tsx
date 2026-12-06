"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAccount, useChains } from "wagmi";

import { BorrowerWorkspace } from "@/components/BorrowerWorkspace";
import { deployments } from "@/generated/deployments";
import { anvil } from "@/lib/chains";
import { bpsToPercent } from "@/lib/format";
import record from "./rehearsal/record.json";

import styles from "./page.module.css";

export default function Page() {
  const chains = useChains();
  const { isConnected } = useAccount();
  const [local, setLocal] = useState(false);
  useEffect(() => {
    setLocal(["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname));
  }, []);
  const availableNetworks = chains.filter(chain => deployments[chain.id] && (chain.id !== anvil.id || local));
  const walletAvailable = availableNetworks.length > 0;
  const inWorkspace = walletAvailable && isConnected;

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div>
          <Link href="/" className={styles.brand}>
            <span aria-hidden="true" className={styles.logo}><i /><i /><i /></span>
            Karma <span>Sentinel</span>
          </Link>
          <nav aria-label="Main navigation">
            {inWorkspace ? <Link href="/rehearsal#start">Guided demo</Link> : <a href="#how-it-works">How it works</a>}
            <a href="#wallet-setup">{inWorkspace ? "My workspace" : "Wallet setup"}</a>
          </nav>
        </div>
      </header>
      <main className={styles.work}>
        <section className={styles.hero} hidden={inWorkspace} aria-labelledby="page-title">
          <div className={styles.intro}>
            <p className={styles.eyebrow}>Testnet borrowing</p>
            <h1 id="page-title">Stay ahead of{" "}<br className={styles.desktopBreak} />liquidation.</h1>
            <p className={styles.lede}>Sentinel watches the collateral behind a loan. If the loan gets risky, it can repay part of what you owe within a limit you set.</p>
            <div className={styles.actions}>
              {walletAvailable && <a href="#wallet-setup" className={styles.primary}>Set up my wallet <span aria-hidden="true">→</span></a>}
              <Link href="/rehearsal#start" className={walletAvailable ? styles.secondary : styles.primary}>Start guided demo <span aria-hidden="true">→</span></Link>
            </div>
            <p className={styles.helper}>The demo takes about a minute and requires no wallet.</p>
          </div>
          <aside className={styles.preview} aria-labelledby="preview-title">
            <div className={styles.previewHead}>
              <span className={styles.previewIcon} aria-hidden="true">↗</span>
              <div><h2 id="preview-title">What happened in the demo</h2><p>Recorded Anvil test loan</p></div>
            </div>
            <dl>
              <div><dt>After a price drop</dt><dd className={styles.risky}>{bpsToPercent(BigInt(record.repayment.actualBefore))}</dd></div>
              <div><dt>Liquidation starts below</dt><dd>{bpsToPercent(BigInt(record.repayment.liquidation))}</dd></div>
              <div><dt>After Sentinel repaid</dt><dd className={styles.recovered}>{bpsToPercent(BigInt(record.repayment.actualAfter))}</dd></div>
            </dl>
            <p>These ratios show the value of the collateral relative to the debt.</p>
          </aside>
        </section>

        <section className={styles.how} hidden={inWorkspace} id="how-it-works" aria-labelledby="how-title">
          <h2 id="how-title">How it works</h2>
          <ol>
            <li><h3>Open a test loan</h3><p>Verify a test score, lock test collateral, then borrow test kUSDC.</p></li>
            <li><h3>Set your limits</h3><p>Choose what Sentinel can spend per repayment, its total budget, and when permission ends.</p></li>
            <li><h3>Monitor your loan</h3><p>Review your loan’s risk, the agent’s decisions, and the result of any repayment.</p></li>
          </ol>
        </section>

        <section id="wallet-setup" className={styles.walletSection} aria-labelledby="wallet-title">
          <header>
            {inWorkspace ? <><h1 id="wallet-title">My loan workspace</h1><p>Set up or manage your test loan.</p></>
              : <><h2 id="wallet-title">Wallet setup</h2><p>Use a test wallet to open and manage your own position.</p></>}
          </header>
          {walletAvailable ? <BorrowerWorkspace networks={availableNetworks} /> : (
            <div className={styles.setupNotice}>
              <div>
                <h3>Wallet setup is unavailable on this site</h3>
                <p>This hosted workspace has no public testnet deployment. You can explore the recorded demo or run the wallet workspace on your own local test network.</p>
              </div>
              <a className={styles.secondary} href="https://github.com/ChaitanyaGidwani/Karma/blob/codex/ethglobal-submission/docs/DEPLOYMENT.md">Local setup guide ↗</a>
            </div>
          )}
        </section>
        <footer className={styles.footer}>
          <span>Karma Sentinel · Test tokens only</span>
          <a href="https://github.com/ChaitanyaGidwani/Karma">Source and documentation ↗</a>
        </footer>
      </main>
    </div>
  );
}
