import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { isAddress } from "viem";
import { journalPath } from "@/lib/sentinelJournal";
import { scopeOf } from "@/lib/sentinel";
import { deployments } from "@/generated/deployments";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const url = new URL(request.url);
  const chain = Number(url.searchParams.get("chain"));
  const wallet = url.searchParams.get("wallet") ?? "";
  const controller = deployments[chain]?.Sentinel;
  if (!isAddress(wallet) || !controller) return Response.json({ error: "Unknown wallet or deployment" }, { status: 400 });
  if (!existsSync(journalPath())) return Response.json([]);
  const readOnly = { open: true, readOnly: true };
  const db = new DatabaseSync(journalPath(), readOnly);
  try {
    db.exec("PRAGMA query_only=ON");
    const rows = db.prepare("SELECT payload FROM decisions WHERE scope=? ORDER BY id DESC LIMIT 100")
      .all(scopeOf(chain, controller, wallet)) as { payload: string }[];
    return Response.json(rows.map(row => JSON.parse(row.payload)), { headers: { "Cache-Control": "no-store" } });
  } finally { db.close(); }
}
