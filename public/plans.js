import { planEstimate } from "./plan-prices.js";

const panel = document.getElementById("plans-dialog");
const monthly = document.getElementById("cycle-month");
const annual = document.getElementById("cycle-year");
const cards = [...panel.querySelectorAll("[data-tier]")];
const account = document.getElementById("plans-account");
let tier = "pro";
let yearly = false;

function renderEstimate() {
  monthly.setAttribute("aria-pressed", !yearly);
  annual.setAttribute("aria-pressed", yearly);
  const period = yearly ? "year" : "month";
  for (const card of cards) {
    const key = card.dataset.tier;
    const price = planEstimate(key, yearly);
    card.setAttribute("aria-pressed", key === tier);
    card.querySelector(".price-line strong").textContent = "$" + price.amount;
    card.querySelector(".price-line span").textContent = " / " + period;
    card.querySelector(".price-detail").textContent = key === "free"
      ? "Included with your account"
      : yearly ? "$" + price.monthlyEquivalent + " per month on average" : "Monthly subscription";
  }
  const selected = planEstimate(tier, yearly);
  const label = tier[0].toUpperCase() + tier.slice(1);
  document.getElementById("preview-name").textContent = label + (yearly ? " · Yearly" : " · Monthly");
  document.getElementById("preview-amount").textContent = "$" + selected.amount + " USD per " + period;
  document.getElementById("preview-saving").textContent = selected.saving
    ? "Save $" + selected.saving + " per year" : tier === "free" ? "No subscription" : "Billed monthly";
}

function openPlans() {
  closeSidebar();
  renderEstimate();
  document.getElementById("plan-status").textContent = signedInUser
    ? "Current plan · " + (isPro ? "Pro" : "Free") + "   ·   Previewing a plan won’t change your subscription."
    : "Guest access · Paid plans aren’t available yet.";
  account.querySelector("span").textContent = signedInUser ? "Account details" : "Sign in";
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0;
}
for (const id of ["show-plans", "guest-plans", "account-plans"]) document.getElementById(id).onclick = openPlans;
monthly.onclick = () => { yearly = false; renderEstimate(); };
annual.onclick = () => { yearly = true; renderEstimate(); };
for (const card of cards) card.onclick = () => {
  tier = card.dataset.tier;
  renderEstimate();
  if (matchMedia("(max-width: 720px)").matches) {
    panel.querySelector(".payment-preview").scrollIntoView({block:"nearest"});
  }
};
document.getElementById("close-plans").onclick = () => panel.close();
panel.addEventListener("click", event => { if (event.target === panel) panel.close(); });
account.onclick = () => {
  panel.close();
  if (!accountDialog.open) accountButton.click();
};
