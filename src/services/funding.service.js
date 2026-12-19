import { ObjectId } from "mongodb"

import {
  FUNDING_CURRENCY,
  FUNDING_KIND,
  FUNDING_OPTION_ID,
  FUNDING_PAID_STATUSES,
  FUNDING_PURPOSE,
} from "../config/funding.js"
import { collections } from "../config/db.js"
import { ApiError } from "../utils/api-error.js"
import { reconcilePendingFundingPayments } from "./payment.service.js"
import {
  serializeFunding,
  serializeFundingTransaction,
} from "../utils/serializers.js"
import {
  isValidObjectId,
  readJsonBody,
  readOptionalString,
  readRequiredString,
  validateDateOnly,
} from "../utils/validation.js"

const FUNDING_FIELDS = ["title", "amount", "receivedDate", "note"]
const MANUAL_FUNDING_EXCLUDED_STATUSES = [
  "pending",
  "processing",
  "initiated",
  "unpaid",
  "failed",
  "expired",
  "canceled",
  "cancelled",
]

/**
 * Matches online funding payments across current and legacy document shapes.
 * Funding documents created by the funding checkout store kind/purpose/optionId
 * as "funding"; older records may only have optionId or purpose.
 */
function buildFundingPaymentFilter({ paidOnly = true } = {}) {
  const clauses = [
    {
      $or: [
        { kind: FUNDING_KIND },
        { optionId: FUNDING_OPTION_ID },
        { purpose: FUNDING_PURPOSE },
      ],
    },
  ]

  if (paidOnly) {
    clauses.push({ status: { $in: FUNDING_PAID_STATUSES } })
  }

  return clauses.length === 1 ? clauses[0] : { $and: clauses }
}

function parseObjectId(id) {
  if (!isValidObjectId(id)) {
    throw new ApiError(404, "Funding record not found.", "NOT_FOUND")
  }

  return new ObjectId(id)
}

function parseAmount(value) {
  if (typeof value === "number") {
    return value
  }

  if (typeof value === "string") {
    const trimmed = value.trim()

    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
      return Number(trimmed)
    }
  }

  throw new ApiError(
    400,
    "Amount must be a number greater than 0.",
    "VALIDATION_ERROR"
  )
}

function validateFundingFields(source) {
  const title = readRequiredString(source.title, "Funding title", 120)
  const amountValue = parseAmount(source.amount)

  if (!Number.isFinite(amountValue) || amountValue <= 0) {
    throw new ApiError(
      400,
      "Amount must be a number greater than 0.",
      "VALIDATION_ERROR"
    )
  }

  if (amountValue > 1_000_000_000) {
    throw new ApiError(400, "Amount is too large.", "VALIDATION_ERROR")
  }

  const receivedDate = validateDateOnly(source.receivedDate, "Received date")
  const note = readOptionalString(source.note, 600)

  return {
    title,
    amount: Math.round(amountValue * 100) / 100,
    receivedDate,
    note,
  }
}

export async function listFundingRecords() {
  const { funding } = collections()
  const docs = await funding
    .find({})
    .sort({ receivedDate: -1, createdAt: -1 })
    .limit(200)
    .toArray()

  return docs.map(serializeFunding)
}

function parsePositiveInteger(value, fallback, maximum) {
  if (value === undefined || value === null || value === "") {
    return fallback
  }

  if (typeof value !== "string" || !/^\d+$/.test(value.trim())) {
    throw new ApiError(
      400,
      "Pagination parameters must be positive whole numbers.",
      "VALIDATION_ERROR"
    )
  }

  const parsed = Number(value.trim())

  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maximum) {
    throw new ApiError(
      400,
      "Pagination parameters are out of range.",
      "VALIDATION_ERROR"
    )
  }

  return parsed
}

/**
 * Total successful funding = admin-confirmed manual funding records plus
 * Stripe funding payments whose status is verified as paid. Pending, failed,
 * expired, and cancelled payment attempts are never included.
 */
export async function getFundingSummary({ reconcile = true } = {}) {
  if (reconcile) {
    await reconcilePendingFundingPayments()
  }

  const { funding, payments } = collections()
  const [manualSummary, onlineSummary] = await Promise.all([
    funding
      .aggregate([
        {
          // Legacy admin-entered records have no status and are confirmed
          // funding. Exclude any explicitly non-successful status values.
          $match: {
            status: { $nin: MANUAL_FUNDING_EXCLUDED_STATUSES },
          },
        },
        {
          $group: {
            _id: null,
            total: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    payments
      .aggregate([
        { $match: buildFundingPaymentFilter() },
        {
          $group: {
            _id: null,
            totalMinor: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
  ])

  const manualTotal = Number(manualSummary[0]?.total) || 0
  const manualCount = manualSummary[0]?.count ?? 0
  const onlineTotalMinor = Number(onlineSummary[0]?.totalMinor) || 0
  const onlineCount = onlineSummary[0]?.count ?? 0
  const onlineTotal = onlineTotalMinor / 100

  return {
    totalFunding: Math.round((manualTotal + onlineTotal) * 100) / 100,
    totalFundingRecords: manualCount + onlineCount,
    verifiedOnlineFunding: Math.round(onlineTotal * 100) / 100,
    verifiedOnlineTransactions: onlineCount,
    currency: FUNDING_CURRENCY,
  }
}

/**
 * Paginated list of verified successful online funding transactions,
 * newest first. Only donor name, amount, currency, and funding date are
 * returned for public consumption within the authenticated funding page.
 */
export async function listFundingTransactions(rawQuery = {}) {
  const page = parsePositiveInteger(rawQuery?.page, 1, 1_000_000)
  const limit = parsePositiveInteger(rawQuery?.limit, 8, 50)
  await reconcilePendingFundingPayments()

  const { payments } = collections()
  const filter = buildFundingPaymentFilter()
  const skip = (page - 1) * limit

  const [docs, total, summary] = await Promise.all([
    payments
      .find(filter)
      .sort({ paidAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
    payments.countDocuments(filter),
    getFundingSummary({ reconcile: false }),
  ])

  return {
    transactions: docs.map(serializeFundingTransaction),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
    summary,
  }
}

export async function createFundingRecord(user, rawBody) {
  const body = readJsonBody(rawBody)
  const fields = validateFundingFields(body)
  const { funding } = collections()
  const now = new Date()
  const doc = {
    _id: new ObjectId(),
    ...fields,
    createdBy: user.id,
    createdByName: user.name,
    createdAt: now,
    updatedAt: now,
  }

  await funding.insertOne(doc)
  return serializeFunding(doc)
}

export async function updateFundingRecord(id, rawBody) {
  const body = readJsonBody(rawBody)
  const { funding } = collections()
  const existing = await funding.findOne({ _id: parseObjectId(id) })

  if (!existing) {
    throw new ApiError(404, "Funding record not found.", "NOT_FOUND")
  }

  const providedFields = FUNDING_FIELDS.filter((key) =>
    Object.prototype.hasOwnProperty.call(body, key)
  )

  if (providedFields.length === 0) {
    throw new ApiError(400, "No changes were provided.", "VALIDATION_ERROR")
  }

  const merged = {
    title: existing.title,
    amount: existing.amount,
    receivedDate: existing.receivedDate,
    note: existing.note,
  }

  for (const key of providedFields) {
    merged[key] = body[key]
  }

  const fields = validateFundingFields(merged)
  const update = {
    ...fields,
    updatedAt: new Date(),
  }

  await funding.updateOne({ _id: existing._id }, { $set: update })

  return serializeFunding({ ...existing, ...update })
}

export async function deleteFundingRecord(id) {
  const { funding } = collections()
  const result = await funding.deleteOne({ _id: parseObjectId(id) })

  if (result.deletedCount === 0) {
    throw new ApiError(404, "Funding record not found.", "NOT_FOUND")
  }
}
