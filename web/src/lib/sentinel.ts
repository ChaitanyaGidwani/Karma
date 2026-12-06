import type { Hex } from "viem";

export const riskNames = ["SAFE", "WARNING", "CRITICAL"] as const;
export const gates = [
  "Ready", "Protection disabled", "Protocol paused", "Authorization expired",
  "Oracle price stale", "Position healthy", "Price update already handled",
  "Budget, balance or allowance exhausted", "Repayment cannot improve the ratio",
] as const;
export const json = (value: unknown) => JSON.stringify(value, (_, v) => typeof v === "bigint" ? v.toString() : v);

export const scopeOf = (chain: number, controller: string, borrower: string) =>
  [chain, controller.toLowerCase(), borrower.toLowerCase()].join("/");
export type Entry = {
  at: string; block: string; borrower: string; chain: number; controller: string;
  risk: string; gate: string; action: string; rationale: string; source: string;
  status: string; amount: string; ratio: string; expected: string; liquidation: string;
  perAction: string; budget: string; spent: string; available: string; expires: string;
  debt: string; collateral: string; collateralUsd: string; fresh: boolean; borrowBps: string;
  distanceBps: string; collateralPrice: string; debtPrice: string; collateralUpdated: string;
  debtUpdated: string; agent: string; debtToken: string;
  nonce: string; observation: Hex; hash?: Hex; actualBefore?: string; actualAfter?: string; receiptBlock?: string;
};

