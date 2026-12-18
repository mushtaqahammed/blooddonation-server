import { ObjectId } from "mongodb"

import { collections } from "../config/db.js"
import { ApiError } from "../utils/api-error.js"
import { hashPassword, verifyPassword } from "../utils/password.js"
import {
  isUserRole,
  normalizeUserStatus,
  serializeUser,
} from "../utils/serializers.js"
import {
  EMAIL_PATTERN,
  readJsonBody,
  validateRegistrationFields,
} from "../utils/validation.js"

const ROLE_LABELS = {
  donor: "a Donor",
  volunteer: "a Volunteer",
  admin: "an Admin",
}

// A syntactically valid hash used to run the same scrypt work for unknown
// emails, avoiding a timing side-channel that reveals registered accounts.
const DUMMY_PASSWORD_HASH = `${"0".repeat(32)}:${"0".repeat(128)}`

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

  // The role is restricted to publicly permitted roles during validation.
  // Admin accounts can only be granted by an existing administrator, and
  // status values from the request body are intentionally ignored.
  const userDoc = {
    _id: userId,
    name: fields.name,
    email: fields.email,
    emailVerified: false,
    image: fields.image,
    role: fields.role,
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
  const requestedRole =
    body.role === undefined || body.role === null || body.role === ""
      ? null
      : body.role

  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new ApiError(
      400,
      "Please enter a valid email address.",
      "INVALID_EMAIL"
    )
  }

  if (!password) {
    throw new ApiError(400, "Please enter your password.", "INVALID_PASSWORD")
  }

  if (requestedRole !== null && !isUserRole(requestedRole)) {
    throw new ApiError(400, "Please select a valid role.", "VALIDATION_ERROR")
  }

  const userDoc = await findUserByEmail(email)
  const { accounts } = collections()
  const account = userDoc
    ? await accounts.findOne({
        userId: userDoc._id,
        providerId: "credential",
      })
    : null

  const storedPasswordHash =
    account?.password && typeof account.password === "string"
      ? account.password
      : DUMMY_PASSWORD_HASH
  const passwordMatches = await verifyPassword(storedPasswordHash, password)

  if (!userDoc || !account || !passwordMatches) {
    throw new ApiError(
      401,
      "Invalid email or password. Please try again.",
      "INVALID_EMAIL_OR_PASSWORD"
    )
  }

  if (normalizeUserStatus(userDoc.status) === "blocked") {
    throw new ApiError(
      403,
      "Your account has been blocked. Please contact an administrator.",
      "ACCOUNT_BLOCKED"
    )
  }

  if (!isUserRole(userDoc.role)) {
    throw new ApiError(
      403,
      "Your account role is unavailable. Please contact an administrator.",
      "ROLE_UNAVAILABLE"
    )
  }

  if (requestedRole !== null && userDoc.role !== requestedRole) {
    throw new ApiError(
      403,
      `This account is registered as ${ROLE_LABELS[userDoc.role]}, not ${
        ROLE_LABELS[requestedRole]
      }. Please select the correct role and try again.`,
      "ROLE_MISMATCH"
    )
  }

  return {
    user: serializeUser(userDoc),
    rememberMe: body.rememberMe === true,
  }
}
