import Stripe from "stripe"

import { env } from "./env.js"
import { ApiError } from "../utils/api-error.js"

let stripeClient = null

/**
 * Lazily initializes the Stripe client so the API can still start for
 * non-payment features when Stripe credentials are not configured.
 */
export function getStripeClient() {
  if (!env.stripeSecretKey) {
    throw new ApiError(
      503,
      "Online payments are not configured yet. Please try again later.",
      "PAYMENTS_NOT_CONFIGURED"
    )
  }

  if (!stripeClient) {
    stripeClient = new Stripe(env.stripeSecretKey, {
      maxNetworkRetries: 2,
    })
  }

  return stripeClient
}
