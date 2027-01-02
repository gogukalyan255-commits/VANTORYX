import test from "node:test";
import assert from "node:assert/strict";
import { planEstimate } from "../public/plan-prices.js";

test("preview prices use USD and yearly totals equal ten months", () => {
  for (const [tier, price] of [["free", 0], ["pro", 19], ["max", 49]]) {
    const monthly = planEstimate(tier, false);
    const yearly = planEstimate(tier, true);
    assert.equal(monthly.amount, price);
    assert.equal(monthly.saving, 0);
    assert.equal(yearly.amount, monthly.amount * 10);
    assert.equal(yearly.saving, price * 2);
    assert.equal(yearly.monthlyEquivalent, (price * 10 / 12).toFixed(2));
  }
});
test("preview rejects unknown tiers or cycles", () => {
  assert.throws(() => planEstimate("unknown", false));
  assert.throws(() => planEstimate("pro", "false"));
});
