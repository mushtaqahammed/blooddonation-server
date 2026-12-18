import { ObjectId } from "mongodb"

import { collections } from "../config/db.js"
import { ApiError } from "../utils/api-error.js"
import { hashPassword, verifyPassword } from "../utils/password.js"
import { serializeUser } from "../utils/serializers.js"
import {
  EMAIL_PATTERN,
  readJsonBody,
  validateRegistrationFields,
} from "../utils/validation.js"

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

async function findUserByEmail(email) {
  const { users } = collections()
  return users.findOne({
    email: { $regex: `^${escapeRegex(email)}$`, $options: "i" },
  })
}

export async function registerUser(rawBody) {
  const body = readJsonBody(rawBody)
  const fields = validateRegistrationFields(body)
  const existingUser = await findUserByEmail(fields.email)

  if (existingUser) {
    throw new ApiError(
      409,
      "An account with this email address already exists.",
      "USER_ALREADY_EXISTS"
    )
  }

  const { users, accounts } = collections()
  const passwordHash = await hashPassword(fields.password)
  const now = new Date()
  const userId = new ObjectId()

  // Role and status are always assigned by the server. Any role/status values
  // present in the request body are intentionally ignored.
  const userDoc = {
    _id: userId,
    name: fields.name,
    email: fields.email,
    emailVerified: false,
    image: fields.image,
    role: "donor",
    status: "active",
    bloodGroup: fields.bloodGroup,
    district: fields.district,
    upazila: fields.upazila,
    createdAt: now,
    updatedAt: now,
  }

  try {
    await users.insertOne(userDoc)
    await accounts.insertOne({
      _id: new ObjectId(),
      accountId: userId.toString(),
      providerId: "credential",
      userId,
      password: passwordHash,
      createdAt: now,
      updatedAt: now,
    })
  } catch (error) {
    // Roll back the user if the credential account could not be created.
    await users.deleteOne({ _id: userId }).catch(() => {})
    if (error?.code === 11000) {
      throw new ApiError(
        409,
        "An account with this email address already exists.",
        "USER_ALREADY_EXISTS"
      )
    }
    throw error
  }

  return serializeUser(userDoc)
}

export async function signInUser(rawBody) {
  const body = readJsonBody(rawBody)
  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : ""
  const password = typeof body.password === "string" ? body.password : ""

  if (!email || !EMAIL_PATTERN.test(email)) {
    throw new ApiError(
      400,
      "Please enter a valid email address.",
      "INVALID_EMAIL"
    )
  }

  if (!password) {
    throw new ApiError(400, "Please enter your password.", "INVALID_PASSWORD")
  }

  const userDoc = await findUserByEmail(email)
  const { accounts } = collections()
  const account = userDoc
    ? await accounts.findOne({
        userId: userDoc._id,
        providerId: "credential",
      })
    : null

  const passwordMatches =
    account?.password && typeof account.password === "string"
      ? await verifyPassword(account.password, password)
      : false

  if (!userDoc || !passwordMatches) {
    throw new ApiError(
      401,
      "Invalid email or password. Please try again.",
      "INVALID_EMAIL_OR_PASSWORD"
    )
  }

  return {
    user: serializeUser(userDoc),
    rememberMe: body.rememberMe === true,
  }
}
