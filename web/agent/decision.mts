import type { ContractFunctionReturnType } from "viem";
import type { sentinelAbi } from "../src/generated/abis.ts";

export type Quote = ContractFunctionReturnType<typeof sentinelAbi, "view", "preview">;
import { gates, json, riskNames } from "../src/lib/sentinel.ts";

export type Choice = { action: "REPAY" | "HOLD"; rationale: string; source: string };

export async function decide(q: Quote, infer?: (facts: string) => Promise<unknown>): Promise<Choice> {
  if (q.gate !== 0 || q.amount === 0n)
    return { action: "HOLD", rationale: gates[q.gate] ?? "Policy unavailable", source: "policy" };
  if (!infer)
    return { action: "REPAY", rationale: "The capped repayment improves the ratio toward the borrow requirement plus 100 bps.", source: "rules preview" };

  const facts = json({ risk: riskNames[q.metrics.risk], currentRatioBps: q.metrics.ratioBps,
    liquidationBps: q.metrics.liquidationBps, targetBps: q.metrics.borrowBps + 100n,
    amountInDebtAtoms: q.amount, expectedRatioBps: q.afterBps, availableInDebtAtoms: q.available });
  try {
    const answer = await infer(facts);
    if (!answer || typeof answer !== "object" || !("action" in answer) || !("rationale" in answer)
      || Object.keys(answer).length !== 2 || (answer.action !== "REPAY" && answer.action !== "HOLD")
      || typeof answer.rationale !== "string" || !answer.rationale.trim() || answer.rationale.length > 500)
      throw new Error("Invalid recommendation");
    return { action: answer.action, rationale: answer.rationale, source: "model" };
  } catch {
    return { action: "HOLD", rationale: "The model was unavailable or returned an invalid recommendation.", source: "model unavailable" };
  }
}

export async function infer(facts: string): Promise<unknown> {
  const endpoint = process.env.SENTINEL_MODEL_URL ?? "https://api.openai.com/v1/chat/completions";
  const url = new URL(endpoint);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))
    throw new Error("Model endpoint must use HTTPS or loopback");
  const key = process.env.SENTINEL_MODEL_KEY;
  const response = await fetch(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(45000),
    headers: { "Content-Type": "application/json", ...(key && { Authorization: `Bearer ${key}` }) },
    body: JSON.stringify({ model: process.env.SENTINEL_MODEL, response_format: { type: "json_object" },
      messages: [{ role: "system", content: "Choose REPAY or HOLD for this testnet borrower. REPAY accepts exactly the supplied capped amount. Prefer it when fresh, policy-approved and improving liquidation distance. Return JSON with only action and rationale (one short explanation). All ratios are basis points." },
        { role: "user", content: facts }] }) });
  if (!response.ok) throw new Error("Model request failed");
  return JSON.parse((await response.json()).choices[0].message.content);
}
