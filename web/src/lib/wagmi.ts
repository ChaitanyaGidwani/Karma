import type { Address } from "viem";
import { http, createConfig } from "wagmi";

import type { Deployment } from "@/generated/deployments";
import { injected } from "wagmi/connectors";

import { anvil, sepolia, hederaTestnet, DEFAULT_CHAIN_ID } from "./chains";

/**
 * Injected connector only.
 *
 * WalletConnect would need a cloud project id, which means an account. Karma is
 * meant to run end to end with no signups, so the browser wallet is the only
 * transport and the UI says so plainly when none is present.
 */
export const wagmiConfig = createConfig({
  chains: DEFAULT_CHAIN_ID === 296 ? [hederaTestnet, anvil, sepolia] : [anvil, sepolia, hederaTestnet],
  connectors: [injected()],
  transports: {
    [hederaTestnet.id]: http(process.env.NEXT_PUBLIC_HEDERA_TESTNET_RPC_URL ?? hederaTestnet.rpcUrls.default.http[0]),
    [anvil.id]: http("http://127.0.0.1:8545"),
    [sepolia.id]: http(process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL ?? "https://rpc.sepolia.org"),
  },
  ssr: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}

export type WalletNetwork = (typeof wagmiConfig.chains)[number];
export type WalletChainId = WalletNetwork["id"];
export type WalletSession = { address: Address; chainId: WalletChainId; deployment: Deployment };
