"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Address } from "viem";
import { useAccount, useConnect, useDisconnect, useReadContract, useSwitchChain, useWriteContract } from "wagmi";

import { lendingpoolAbi, scoreoracleAbi } from "@/generated/abis";
import { deployments } from "@/generated/deployments";
import { isUserRejection } from "@/lib/errors";
import { truncateAddress } from "@/lib/format";
import { useOnChainScore, usePosition } from "@/lib/karma";
import { signerApi, toContractAttestation, type ModelReport, type ScoreResponse } from "@/lib/signer";
import { useWalletTransaction } from "@/lib/useWalletTransaction";
import type { WalletNetwork, WalletSession } from "@/lib/wagmi";

import { ModelPanel } from "./ModelPanel";
import { LoanOverview, PositionPanel } from "./PositionPanel";
import { ScoreBreakdown } from "./ScoreBreakdown";
import { SentinelPanel } from "./SentinelPanel";
import { VerificationPanel } from "./VerificationPanel";
import styles from "@/app/page.module.css";

export function BorrowerWorkspace({ networks }: { networks: readonly WalletNetwork[] }) {
  const { address, chainId, status } = useAccount();
  const { connectors, connectAsync } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChainAsync } = useSwitchChain();
  const [walletAvailable, setWalletAvailable] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const network = networks.find(candidate => candidate.id === chainId);
  const deployment = network ? deployments[network.id] : undefined;

  useEffect(() => {
    const check = () => setWalletAvailable("ethereum" in window);
    check();
    const announced = () => setWalletAvailable(true);
    window.addEventListener("ethereum#initialized", check);
    window.addEventListener("eip6963:announceProvider", announced);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    return () => {
      window.removeEventListener("ethereum#initialized", check);
      window.removeEventListener("eip6963:announceProvider", announced);
    };
  }, []);

  async function runWalletAction(action: () => Promise<unknown>) {
    setBusy(true);
    setMessage("");
    try { await action(); }
    catch (error) {
      setMessage(isUserRejection(error)
        ? "You cancelled in your wallet. You can try again when ready."
        : "Could not reach the wallet. Unlock it, check the network, and try again.");
    } finally { setBusy(false); }
  }

  return (
    <div className={styles.workspace}>
      <div className={styles.connection}>
        {status === "connecting" || status === "reconnecting" ? <p role="status">Connecting your wallet…</p> : address ? (
          <>
            <div>
              <strong title={address}>{truncateAddress(address)}</strong>
              <p>{network?.name ?? "Switch to a supported test network"}</p>
            </div>
            <button type="button" className={styles.secondary} onClick={() => disconnect()}>Disconnect</button>
          </>
        ) : (
          <>
            <div><h3>Connect a test wallet</h3><p>Connecting lets Karma read your address. You approve transactions separately in your wallet.</p></div>
            <button type="button" className={styles.primary} disabled={busy || !walletAvailable || !connectors[0]}
              onClick={() => void runWalletAction(() => connectAsync({ connector: connectors[0]! }))}>Connect wallet</button>
          </>
        )}
      </div>
      {!walletAvailable && !address && <p className={styles.notice}>No browser wallet found. Open this page in a browser with an Ethereum-compatible wallet, or use the <Link href="/rehearsal#start">guided demo</Link>.</p>}
      {message && <p className={styles.notice} role="status">{message}</p>}
      {address && !network && (
        <div className={styles.notice}>
          <p>Choose a network where Karma is deployed. Your wallet will ask you to approve the switch.</p>
          <div className={styles.actions}>{networks.map(chain => (
            <button key={chain.id} type="button" className={styles.primary} disabled={busy}
              onClick={() => void runWalletAction(() => switchChainAsync({ chainId: chain.id }))}>Switch to {chain.name}</button>
          ))}</div>
        </div>
      )}
      {address && network && deployment && <ConnectedWorkspace key={`${network.id}:${address}`} session={{ address, chainId: network.id, deployment }} />}
    </div>
  );
}

function ConnectedWorkspace({ session }: { session: WalletSession }) {
  const { address, chainId, deployment } = session;
  const score = useOnChainScore(address);
  const position = usePosition(address);
  const [view, setView] = useState<"loan" | "protection" | "score">("loan");
  const [scored, setScored] = useState<ScoreResponse | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [scoreError, setScoreError] = useState<string | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const market = useReadContract({ chainId, address: deployment.LendingPool, abi: lendingpoolAbi, functionName: "availableLiquidity" });
  const hasDebt = position.debt !== undefined && position.debt > 0n;
  const hasCollateral = position.collateral !== undefined && position.collateral > 0n;
  const isLoaded = market.data !== undefined && position.debt !== undefined && position.collateral !== undefined && score.score !== undefined;
  const hasReadError = market.isError || position.isError || score.isError ||
    (market.data !== undefined && position.isSuccess && score.isSuccess && !isLoaded);
  const activeStep = hasDebt ? 3 : !score.valid ? 0 : !hasCollateral ? 1 : 2;
  const setup = [
    { label: "Verify your score", done: score.valid },
    { label: "Deposit collateral", done: hasCollateral },
    { label: "Borrow test kUSDC", done: hasDebt },
    { label: "Set up protection", done: false },
  ];
  const heading = hasDebt ? view === "protection" ? "Protect your loan" : view === "score" ? "Borrowing score" : "Manage your loan"
    : setup[activeStep]!.label;

  async function requestScore() {
    setRequesting(true);
    setScoreError(null);
    setScored(null);
    try {
      const result = await signerApi.score(address);
      if (result.chain_id !== chainId || result.score_oracle.toLowerCase() !== deployment.ScoreOracle.toLowerCase()
        || result.wallet.toLowerCase() !== address.toLowerCase()) {
        setScoreError("The score service is configured for a different wallet or network.");
        return;
      }
      if (!result.signature || !result.attestation || result.attestation.wallet.toLowerCase() !== address.toLowerCase()) {
        setScoreError("The score service did not return a signed score for your wallet.");
        return;
      }
      setScored(result);
    } catch {
      setScoreError("The score service is unavailable. Check that it is running for this test network, then try again.");
    } finally { setRequesting(false); }
  }

  function refresh() {
    return Promise.all([market.refetch(), position.refetch(), score.refetch()]);
  }

  if (!isLoaded) return (
    <div className={styles.notice} role="status">
      <p>{hasReadError ? "Karma could not read your loan on this network. Check the test network and deployment." : "Checking your testnet loan and borrowing score…"}</p>
      {hasReadError && <button type="button" className={styles.secondary} onClick={() => void refresh()}>Try again</button>}
    </div>
  );

  return (
    <div className={styles.workspaceBody}>
      <aside className={styles.checklist} aria-label={hasDebt ? "Loan workspace" : "Loan setup progress"}>
        {hasDebt ? (
          <nav aria-label="Manage your loan">
            {([
              ["loan", "Loan overview"], ["protection", "Protection"], ["score", "Borrowing score"],
            ] as const).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>
            ))}
          </nav>
        ) : (
          <ol>{setup.map((step, index) => (
            <li key={step.label} aria-current={activeStep === index ? "step" : undefined}>
              <span aria-hidden="true">{step.done ? "✓" : index + 1}</span>
              <span>{step.label}{index === 3 && <small>Optional</small>}{step.done && <span className={styles.visuallyHidden}> completed</span>}</span>
            </li>
          ))}</ol>
        )}
      </aside>
      <section className={styles.workspaceCard} aria-labelledby="workspace-heading">
        <h3 id="workspace-heading">{heading}</h3>
        {hasDebt && view === "loan" ? (
          <>
            <LoanOverview position={position} />
            <div className={styles.actions}>
              {deployment.Sentinel && <button type="button" className={styles.primary} onClick={() => setView("protection")}>Manage protection</button>}
              <Link className={styles.secondary} href="/rehearsal#start">See a protected loan</Link>
            </div>
            <details className={styles.disclosure}><summary>Repay manually</summary>
              <PositionPanel key="repay" session={session} position={position} mode="repay" />
            </details>
            <details className={styles.disclosure}><summary>Add collateral</summary>
              <PositionPanel key="add" session={session} position={position} mode="collateral" />
            </details>
            <details className={styles.disclosure}><summary>Borrow more</summary>
              {score.valid ? <PositionPanel key="borrow-more" session={session} position={position} mode="borrow" />
                : <button type="button" className={styles.secondary} onClick={() => setView("score")}>Refresh your borrowing score</button>}
            </details>
          </>
        ) : hasDebt && view === "protection" ? (
          deployment.Sentinel ? <SentinelPanel embedded /> : <p>Automatic protection is unavailable on this deployment. You can repay manually from the loan overview.</p>
        ) : activeStep === 0 || (hasDebt && view === "score") ? (
          <ScoreStep session={session} scored={scored} valid={score.valid} onRequest={requestScore} requesting={requesting}
            error={scoreError} onConfirmed={async () => { setScored(null); await refresh(); }} />
        ) : (
          <PositionPanel key={activeStep} session={session} position={position} mode={activeStep === 1 ? "collateral" : "borrow"} />
        )}
        {!hasDebt && deployment.Sentinel && <details className={styles.disclosure}>
          <summary>Manage an existing repayment permission</summary>
          <SentinelPanel embedded />
        </details>}
        <details className={styles.disclosure} onToggle={event => setAdvanced(event.currentTarget.open)}>
          <summary>Technical details</summary>
          {advanced && <TechnicalDetails address={address} scored={scored} requesting={requesting} error={scoreError} onRequest={requestScore} />}
        </details>
      </section>
    </div>
  );
}

function ScoreStep({ session, scored, valid, onRequest, requesting, error, onConfirmed }: {
  session: WalletSession; scored: ScoreResponse | null; valid: boolean; onRequest: () => void;
  requesting: boolean; error: string | null; onConfirmed: () => Promise<unknown>;
}) {
  const { address, chainId, deployment } = session;
  const { writeContractAsync } = useWriteContract();
  const transaction = useWalletTransaction(chainId);
  const { attestation, signature } = scored ?? {};

  async function saveScore() {
    if (!attestation || !signature || !transaction.client) return;
    const client = transaction.client;
    const call = {
      address: deployment.ScoreOracle, abi: scoreoracleAbi, functionName: "submitAttestation",
      args: [toContractAttestation(attestation), signature], account: address,
    } as const;
    await transaction.run(async () => {
      await client.simulateContract(call);
      return writeContractAsync({ ...call, chainId });
    }, onConfirmed);
  }

  return (
    <div className={styles.score}>
      <p>{valid ? "Your wallet has a verified borrowing score." : "A borrowing score determines how much collateral this test network requires. Request a score, then save it to your wallet’s record on the network."}</p>
      <p className={styles.helper}>Scores use synthetic test data and are for demonstration only.</p>
      {attestation && signature && <p>Signed test score <strong>{attestation.score}</strong></p>}
      <div className={styles.actions}>
        {attestation && signature ? (
          <>
            <button type="button" className={styles.primary} disabled={transaction.busy} onClick={() => void saveScore()}>
              {transaction.busy ? "Waiting for confirmation…" : "Save score on chain"}
            </button>
            <button type="button" className={styles.secondary} disabled={transaction.busy || requesting} onClick={onRequest}>Request a new score</button>
          </>
        ) : <button type="button" className={styles.primary} disabled={requesting} onClick={onRequest}>
          {requesting ? "Requesting your score…" : "Request test score"}
        </button>}
      </div>
      {(error || transaction.status) && <p role="status">{error ?? transaction.status}</p>}
    </div>
  );
}

function TechnicalDetails({ address, scored, requesting, error, onRequest }: {
  address: Address; scored: ScoreResponse | null; requesting: boolean; error: string | null; onRequest: () => void;
}) {
  const [report, setReport] = useState<ModelReport | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    signerApi.modelReport().then(value => { if (active) setReport(value); })
      .catch(() => { if (active) setReportError("Model report unavailable."); });
    return () => { active = false; };
  }, []);

  return (
    <div className={styles.technical}>
      <VerificationPanel address={address} scored={scored} onRequest={onRequest} requesting={requesting} requestError={error} />
      <ScoreBreakdown scored={scored} />
      <ModelPanel report={report} error={reportError} loading={!report && !reportError} />
    </div>
  );
}
