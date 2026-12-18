import { ObjectId } from "mongodb"

import { collections } from "../config/db.js"
import { ApiError } from "../utils/api-error.js"
import { serializeFunding } from "../utils/serializers.js"
import {
  isValidObjectId,
  readJsonBody,
  readOptionalString,
  readRequiredString,
  validateDateOnly,
} from "../utils/validation.js"

const FUNDING_FIELDS = ["title", "amount", "receivedDate", "note"]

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
