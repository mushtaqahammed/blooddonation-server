import { ApiError } from "../utils/api-error.js"

export const FUNDING_KIND = "funding"
export const FUNDING_OPTION_ID = "funding"
export const FUNDING_OPTION_NAME = "LifeDrop Funding"
export const FUNDING_DESCRIPTION =
  "One-time funding contribution to support LifeDrop's blood donation community."
export const FUNDING_PURPOSE = "funding"
export const FUNDING_CURRENCY = "bdt"
export const FUNDING_PAID_STATUSES = Object.freeze([
  "paid",
  "succeeded",
  "success",
  "successful",
  "completed",
])
const FUNDING_MIN_AMOUNT_MAJOR = 100
const FUNDING_MAX_AMOUNT_MAJOR = 100_000
const FUNDING_MIN_AMOUNT_MINOR = FUNDING_MIN_AMOUNT_MAJOR * 100
const FUNDING_MAX_AMOUNT_MINOR = FUNDING_MAX_AMOUNT_MAJOR * 100

/**
 * Validates a user-entered funding amount (in major currency units) and
 * converts it to the smallest currency unit on the server. Client-provided
 * minor units or payment metadata are never accepted.
 */
export function parseFundingAmountToMinor(value) {
  let amount

  if (typeof value === "number") {
    amount = value
  } else if (typeof value === "string") {
    const trimmed = value.trim()

    if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) {
      throw new ApiError(
        400,
        "Enter a valid funding amount with up to 2 decimal places.",
        "INVALID_FUNDING_AMOUNT"
      )
    }

    amount = Number(trimmed)
  } else {
    throw new ApiError(
      400,
      "Enter a valid funding amount.",
      "INVALID_FUNDING_AMOUNT"
    )
  }

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ApiError(
      400,
      "Funding amount must be greater than 0.",
      "INVALID_FUNDING_AMOUNT"
    )
  }

  const minor = Math.round(amount * 100)

  if (Math.abs(amount * 100 - minor) > 1e-6) {
    throw new ApiError(
      400,
      "Enter a valid funding amount with up to 2 decimal places.",
      "INVALID_FUNDING_AMOUNT"
    )
  }

  if (minor < FUNDING_MIN_AMOUNT_MINOR) {
    throw new ApiError(
      400,
      `The minimum funding amount is ৳${FUNDING_MIN_AMOUNT_MAJOR}.`,
      "INVALID_FUNDING_AMOUNT"
    )
  }

  if (minor > FUNDING_MAX_AMOUNT_MINOR) {
    throw new ApiError(
      400,
      `The maximum funding amount is ৳${FUNDING_MAX_AMOUNT_MAJOR.toLocaleString("en-US")}.`,
      "INVALID_FUNDING_AMOUNT"
    )
  }

  return minor
}
