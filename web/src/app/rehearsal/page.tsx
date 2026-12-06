import type { Metadata } from "next";
import Link from "next/link";

import { Rehearsal } from "./Rehearsal";
import styles from "./rehearsal.module.css";

export const metadata: Metadata = {
  title: "Karma Sentinel | Anvil rehearsal",
  description: "Follow an archived Sentinel repayment chosen by Qwen and confirmed on a local Anvil chain.",
};

export default function RehearsalPage() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Karma Sentinel / Archived Anvil run</p>
          <h1>Repaying a loan before liquidation</h1>
          <p className={styles.summary}>A borrower granted Sentinel a spending limit. A test oracle price drop put the loan at risk, and Qwen chose a repayment within that limit.</p>
        </div>
        <Link href="/">Open wallet dashboard ↗</Link>
      </header>
      <Rehearsal />
    </main>
  );
}
