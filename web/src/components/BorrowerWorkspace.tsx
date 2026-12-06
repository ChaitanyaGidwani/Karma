"use client";

import { useEffect, useState } from "react";
import { useAccount, useConnect, useDisconnect, useReadContract, useSwitchChain, useWriteContract } from "wagmi";

import { lendingpoolAbi, scoreoracleAbi } from "@/generated/abis";
import { deployments } from "@/generated/deployments";
import { isUserRejection } from "@/lib/errors";
import { chainName } from "@/lib/chains";
import { formatTimestamp, truncateAddress } from "@/lib/format";
import { useOnChainScore, usePosition } from "@/lib/karma";
import { signerApi, toContractAttestation, type ScoreResponse } from "@/lib/signer";
import { useWalletTransaction } from "@/lib/useWalletTransaction";
import type { WalletNetwork, WalletSession } from "@/lib/wagmi";

import { LoanOverview, PositionPanel } from "./PositionPanel";
import { SentinelPanel } from "./SentinelPanel";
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

  const noMarkets = networks.length === 0;
  const connectedToMarket = Boolean(address && network && deployment);
  const connector = connectors.find(item => item.id !== "injected") ?? connectors[0];
  const connecting = status === "connecting" || status === "reconnecting" || busy;

  function connectWallet() {
    if (!walletAvailable || !connector) {
      setMessage("No browser wallet found. Open Karma in a browser with an Ethereum-compatible wallet.");
      return;
    }
    void runWalletAction(() => connectAsync({ connector }));
  }

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div>
          <a href="/" className={styles.brand} aria-label="Karma Sentinel home">
            <span aria-hidden="true" className={styles.logo}><i /><i /><i /></span>
            <span>Karma <span className={styles.brandSecondary}>Sentinel</span></span>
          </a>
          <div className={styles.accountControls}>
            {address && network && networks.length > 1 ? (
              <select className={styles.chain} aria-label="Network" value={network.id} disabled={busy} onChange={event => {
                const selected = networks.find(item => String(item.id) === event.target.value);
                if (selected) void runWalletAction(() => switchChainAsync({ chainId: selected.id }));
              }}>
                {networks.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
              </select>
            ) : address && chainId !== undefined && (
              <span className={styles.chain} title={chainName(chainId)}>{chainName(chainId)}</span>
            )}
            {address ? (
              <details className={styles.accountMenu}>
                <summary title={address}>{truncateAddress(address)} <span aria-hidden="true">▾</span></summary>
                <button className={styles.secondary} type="button" onClick={() => { setMessage(""); disconnect(); }}>Disconnect</button>
              </details>
            ) : (
              <button type="button" className={styles.primary} disabled={connecting} onClick={connectWallet}>
                {connecting ? "Connecting…" : "Connect wallet"}
              </button>
            )}
          </div>
        </div>
      </header>
      <main className={styles.work}>
        <header className={styles.pageIntro}>
          <div><h1>Borrow</h1><p>Manage your collateral, loans, and repayment permissions.</p></div>
          <span className={styles.environment}>Testnet</span>
        </header>
        {message && <p className={styles.walletMessage} role="status">{message}</p>}
        {connectedToMarket && address && network && deployment ? (
          <ConnectedWorkspace key={`${network.id}:${address}`} session={{ address, chainId: network.id, deployment }} />
        ) : (
          <div className={styles.dashboardGrid}>
            <section className={styles.marketCard} aria-labelledby="markets-heading">
              <header className={styles.cardHeader}><h2 id="markets-heading">Markets</h2></header>
              {noMarkets ? (
                <div className={styles.empty}>
                  <span className={styles.marketSymbol} aria-hidden="true">—</span>
                  <h3>No markets available</h3>
                  <p>Borrowing opens when a market is deployed on a supported testnet.</p>
                </div>
              ) : (
                <ul className={styles.markets}>
                  {networks.map(chain => (
                    <li key={chain.id}>
                      <div>
                        <span className={styles.asset} aria-hidden="true">$</span>
                        <div><strong>kUSDC</strong><p>{chain.name} · Collateral kWETH</p></div>
                      </div>
                      {address && <button type="button" className={styles.secondary} disabled={busy}
                        onClick={() => void runWalletAction(() => switchChainAsync({ chainId: chain.id }))}>Switch to {chain.name}</button>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className={styles.marketCard} aria-labelledby="position-heading">
              <header className={styles.cardHeader}><h2 id="position-heading">Your position</h2></header>
              <div className={styles.empty}>
                {!address ? (
                  <><h3>Wallet disconnected</h3><p>Connect your wallet to view positions on available markets.</p></>
                ) : noMarkets ? (
                  <><h3>Market unavailable</h3><p>There is no deployed market to read for this wallet.</p></>
                ) : (
                  <><h3>Switch network</h3><p>Choose a market on a supported network to view your loan.</p></>
                )}
              </div>
            </section>
          </div>
        )}
        <footer className={styles.footer}>
          <span>Karma Sentinel</span>
          <a href="https://github.com/ChaitanyaGidwani/Karma">Documentation ↗</a>
        </footer>
      </main>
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
  const market = useReadContract({ chainId, address: deployment.LendingPool, abi: lendingpoolAbi, functionName: "availableLiquidity" });
  const hasDebt = position.debt !== undefined && position.debt > 0n;
  const hasCollateral = position.collateral !== undefined && position.collateral > 0n;
  const isLoaded = market.data !== undefined && position.debt !== undefined && position.collateral !== undefined && score.score !== undefined;
  const hasReadError = market.isError || position.isError || score.isError ||
    (market.data !== undefined && position.isSuccess && score.isSuccess && !isLoaded);
  const activeStep = !score.valid ? "score" : !hasCollateral ? "collateral" : "borrow";
  const heading = view === "protection" ? "Protection" : view === "score" ? "Borrowing score"
    : hasDebt ? "Manage your loan" : "Open a loan";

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
      <p>{hasReadError ? "Karma could not read your loan on this network. Check the test network and deployment." : "Loading your position…"}</p>
      {hasReadError && <button type="button" className={styles.secondary} onClick={() => void refresh()}>Try again</button>}
    </div>
  );

  return (
    <div className={styles.workspace}>
      <div className={styles.workspaceBody}>
        <aside className={styles.checklist} aria-label="Borrowing workspace">
          <nav aria-label="Position actions">
            {(["loan", "protection", "score"] as const).map(id => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>
                {id === "loan" ? "Loan overview" : id === "protection" ? "Protection" : "Borrowing score"}
              </button>
            ))}
          </nav>
        </aside>
        <section className={styles.workspaceCard} aria-labelledby="workspace-heading">
          <h2 id="workspace-heading">{heading}</h2>
          {view === "loan" && <LoanOverview position={position} />}
          {hasDebt && view === "loan" ? (
            <>
              {deployment.Sentinel && <button type="button" className={styles.primary} onClick={() => setView("protection")}>Manage protection</button>}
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
          ) : view === "protection" ? (
            deployment.Sentinel ? <SentinelPanel /> : <p>Automatic protection is unavailable on this deployment. You can repay manually from the loan overview.</p>
          ) : view === "score" || activeStep === "score" ? (
            <ScoreStep session={session} scored={scored} currentScore={score.valid ? score.score : undefined} expiry={score.attestation?.expiry} onRequest={requestScore} requesting={requesting}
              error={scoreError} onConfirmed={async () => { setScored(null); await refresh(); }} />
          ) : (
            <PositionPanel key={activeStep} session={session} position={position} mode={activeStep} />
          )}
        </section>
      </div>
    </div>
  );
}

function ScoreStep({ session, scored, currentScore, expiry, onRequest, requesting, error, onConfirmed }: {
  session: WalletSession; scored: ScoreResponse | null; currentScore?: number; expiry?: bigint; onRequest: () => void;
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
      {currentScore === undefined ? <p>A verified score is required to borrow and determines your collateral requirement.</p> : (
        <p>Verified borrowing score <strong>{currentScore}</strong>{expiry !== undefined && <> · Expires {formatTimestamp(Number(expiry))}</>}</p>
      )}
      <p className={styles.helper}>Scores on this testnet use synthetic data.</p>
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
