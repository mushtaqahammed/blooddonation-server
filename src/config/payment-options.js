/**
 * Server-side payment catalog. Amounts are stored in the smallest currency
 * unit (for example, cents for USD) and are never accepted from clients.
 */
export const PAYMENT_TYPE_ONE_TIME = "one-time"

export const PAYMENT_OPTIONS = Object.freeze([
  Object.freeze({
    id: "supporter",
    name: "Supporter",
    description:
      "Help keep LifeDrop running for donors and people who need blood.",
    purpose: "platform-support",
    amount: 500,
    currency: "usd",
  }),
  Object.freeze({
    id: "champion",
    name: "Champion",
    description:
      "Support blood donation awareness and donor matching across communities.",
    purpose: "donation-awareness",
    amount: 1000,
    currency: "usd",
  }),
  Object.freeze({
    id: "lifesaver",
    name: "Lifesaver",
    description:
      "Strengthen emergency blood response for patients and hospitals.",
    purpose: "emergency-response",
    amount: 2500,
    currency: "usd",
  }),
])

export function findPaymentOption(id) {
  if (typeof id !== "string") {
    return null
  }

  return PAYMENT_OPTIONS.find((option) => option.id === id) ?? null
}
