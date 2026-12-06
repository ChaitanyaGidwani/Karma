"use client";

import { useEffect, useState } from "react";
import { useChains } from "wagmi";

import { BorrowerWorkspace } from "@/components/BorrowerWorkspace";
import { deployments } from "@/generated/deployments";
import { anvil } from "@/lib/chains";

export default function Page() {
  const chains = useChains();
  const [local, setLocal] = useState(false);

  useEffect(() => {
    setLocal(["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname));
  }, []);

  const networks = chains.filter(chain => deployments[chain.id] && (chain.id !== anvil.id || local));
  return <BorrowerWorkspace networks={networks} />;
}
