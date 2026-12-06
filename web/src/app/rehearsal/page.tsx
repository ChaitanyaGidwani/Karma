import type { Metadata } from "next";
import Link from "next/link";

import { Rehearsal } from "./Rehearsal";
import styles from "./rehearsal.module.css";

export const metadata: Metadata = {
  title: "Karma Sentinel | Borrower protection",
  description: "Review an archived Sentinel repayment selected by Qwen and confirmed on Anvil.",
};

export default function RehearsalPage() {
  return (
    <div className={styles.surface}>
      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <Link className={styles.brand} href="/rehearsal" aria-label="Karma Sentinel transaction archive">
            <span className={styles.mark} aria-hidden="true"><i /><i /><i /></span>
            <span>Karma<span className={styles.brandSecondary}> Sentinel</span></span>
          </Link>
          <nav className={styles.navigation} aria-label="Dashboard navigation">
            <Link href="/rehearsal" aria-current="page">Transaction archive</Link>
            <Link href="/">Borrow <span aria-hidden="true">↗</span></Link>
          </nav>
        </div>
      </header>
      <main className={styles.page}>
        <header className={styles.intro}>
          <div>
            <h1>Archived repayment</h1>
            <p>Receipt and position history from a local Anvil transaction.</p>
          </div>
          <div className={styles.networkBadge}>
            <span className={styles.networkDot} aria-hidden="true" />
            Transaction archive <span className={styles.networkName}>Anvil</span>
          </div>
        </header>
        <Rehearsal />
      </main>
    </div>
  );
}
