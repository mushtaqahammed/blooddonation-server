import { ObjectId } from "mongodb"

import { collections } from "../config/db.js"
import { ApiError } from "../utils/api-error.js"
import {
  CONTACT_PATTERN,
  EMAIL_PATTERN,
  readJsonBody,
  readOptionalString,
  readRequiredString,
} from "../utils/validation.js"

export function validateContactFields(rawBody) {
  const body = readJsonBody(rawBody)
  const fullName = readRequiredString(body.fullName, "Full name", 120)

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : ""

  if (!email || !EMAIL_PATTERN.test(email) || email.length > 254) {
    throw new ApiError(
      400,
      "Please enter a valid email address.",
      "INVALID_EMAIL"
    )
  }

  const phone = readOptionalString(body.phone, 20)

  if (phone && !CONTACT_PATTERN.test(phone)) {
    throw new ApiError(
      400,
      "Please enter a valid phone number.",
      "VALIDATION_ERROR"
    )
  }

  const subject = readRequiredString(body.subject, "Subject", 150)
  const message = readRequiredString(body.message, "Message", 3000)

  return {
    fullName,
    email,
    phone,
    subject,
    message,
  }
}

export async function createContactMessage(rawBody) {
  const fields = validateContactFields(rawBody)
  const { contactMessages } = collections()
  const now = new Date()
  const doc = {
    _id: new ObjectId(),
    ...fields,
    status: "new",
    createdAt: now,
    updatedAt: now,
  }

  await contactMessages.insertOne(doc)

  return {
    id: doc._id.toString(),
    createdAt: now.toISOString(),
  }
}
