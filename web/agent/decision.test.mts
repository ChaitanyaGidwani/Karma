import { test } from "node:test";
import assert from "node:assert/strict";
import { decide, type Quote } from "./decision.mts";

import { gates } from "../src/lib/sentinel.ts";

const quote = {
  gate: 0, amount: 50n, available: 50n, afterBps: 12800n,
  metrics: { risk: 2, ratioBps: 12000n, liquidationBps: 12500n, borrowBps: 13000n },
} as Quote;

test("every blocking gate suppresses model access", async () => {
  for (let gate = 1; gate < gates.length; gate++) {
    let called = false;
    const result = await decide({ ...quote, gate }, async () => { called = true; });
    assert.equal(called, false);
    assert.equal(result.action, "HOLD");
  }
});

test("model cannot add an amount, recipient, or different action", async () => {
  for (const output of [{ action: "REPAY", amount: "51", rationale: "Repay" },
    { action: "TRANSFER", rationale: "Transfer" }, { action: "REPAY", to: "elsewhere", rationale: "Repay" },
    {}, null, { action: "REPAY", rationale: "" }]) {
    assert.equal((await decide(quote, async () => output)).action, "HOLD");
  }
});

test("model can accept or decline only the quoted repayment, and failure holds", async () => {
  for (const action of ["HOLD", "REPAY"]) {
    const result = await decide(quote, async facts => {
      assert.equal(JSON.parse(facts).amountInDebtAtoms, "50");
      return { action, rationale: "Considered position and spending cap." };
    });
    assert.equal(result.action, action);
    assert.equal(result.source, "model");
  }
  assert.equal((await decide(quote, async () => { throw Error(); })).action, "HOLD");
  assert.equal((await decide(quote)).source, "rules preview");
});
