// Display-only USD estimates. The preview never grants an entitlement.
const rates = new Map([["free", 0], ["pro", 19], ["max", 49]]);

export function planEstimate(tier, yearly) {
  if (!rates.has(tier) || typeof yearly !== "boolean") throw new TypeError("Choose a plan and billing period.");
  const monthly = rates.get(tier);
  const amount = yearly ? monthly * 10 : monthly;
  return {
    amount, monthlyEquivalent: yearly ? (amount / 12).toFixed(2) : String(monthly),
    saving: yearly ? 12 * monthly - amount : 0
  };
}
