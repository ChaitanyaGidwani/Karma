"use client";

import { useRef, useState } from "react";
import type { Hash } from "viem";
import { usePublicClient } from "wagmi";

import { decodeRevert, isUserRejection } from "./errors";
import type { WalletChainId } from "./wagmi";

export function useWalletTransaction(chainId: WalletChainId) {
  const client = usePublicClient({ chainId });
  const locked = useRef(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [hash, setHash] = useState<Hash>();

  async function run(send: () => Promise<Hash>, refresh: () => Promise<unknown>) {
    if (locked.current || !client) return;
    locked.current = true;
    setBusy(true);
    setHash(undefined);
    setStatus("Preparing the transaction. Confirm when your wallet opens.");
    let sent: Hash | undefined;
    try {
      sent = await send();
      setHash(sent);
      setStatus("Transaction sent. Waiting for the network to confirm…");
      const receipt = await client.waitForTransactionReceipt({ hash: sent, timeout: 90_000 });
      if (receipt.status !== "success") {
        setStatus("The network rejected this transaction. Review the amount and try again.");
        return;
      }
      setStatus("Confirmed on the network.");
      await refresh();
    } catch (error) {
      setStatus(sent
        ? "The transaction was sent. Check your wallet activity before retrying."
        : isUserRejection(error)
          ? "You cancelled in your wallet. You can try again when ready."
          : decodeRevert(error).message.split("\n")[0] || "Could not complete the transaction.");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return { client, run, busy, status, hash };
}
