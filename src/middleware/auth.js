import { ObjectId } from "mongodb"

import { collections } from "../config/db.js"
import { env } from "../config/env.js"
import { ApiError } from "../utils/api-error.js"
import {
  isUserRole,
  normalizeUserStatus,
} from "../utils/serializers.js"
import { verifyAuthToken } from "../utils/token.js"

function extractToken(req) {
  const cookieToken = req.cookies?.[env.cookieName]

  if (typeof cookieToken === "string" && cookieToken.trim()) {
    return cookieToken
  }

  const authorization = req.headers.authorization

  if (typeof authorization === "string") {
    const [scheme, token] = authorization.split(" ")

    if (scheme?.toLowerCase() === "bearer" && token) {
      return token.trim()
    }
  }

  return null
}

/**
 * Verifies the JWT and loads the current user from MongoDB.
 * Role and account status always come from the database, never from the token
 * or any client-supplied value.
 */
export function requireAuth(req, res, next) {
  Promise.resolve()
    .then(async () => {
      const token = extractToken(req)

      if (!token) {
        throw new ApiError(
          401,
          "You must be signed in to continue.",
          "UNAUTHORIZED"
        )
      }

      let payload

      try {
        payload = verifyAuthToken(token)
      } catch {
        throw new ApiError(
          401,
          "Your session is invalid or has expired. Please sign in again.",
          "UNAUTHORIZED"
        )
      }

      const userId = typeof payload?.sub === "string" ? payload.sub : ""

      if (!ObjectId.isValid(userId)) {
        throw new ApiError(
          401,
          "Your session is invalid or has expired. Please sign in again.",
          "UNAUTHORIZED"
        )
      }

      const { users } = collections()
      const userDoc = await users.findOne({ _id: new ObjectId(userId) })

      if (!userDoc) {
        throw new ApiError(
          401,
          "Your session is no longer valid. Please sign in again.",
          "UNAUTHORIZED"
        )
      }

      req.userDoc = userDoc
      req.user = {
        id: userDoc._id.toString(),
        name: userDoc.name?.trim() || userDoc.email,
        email: userDoc.email,
        image: userDoc.image ?? null,
        role: userDoc.role,
        status: normalizeUserStatus(userDoc.status),
        bloodGroup: userDoc.bloodGroup ?? "",
        district: userDoc.district ?? "",
        upazila: userDoc.upazila ?? "",
      }

      next()
    })
    .catch(next)
}

/**
 * Enforces account status and role permissions after requireAuth.
 * When allowedRoles is omitted, any active user with a valid role is allowed.
 */
export function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    const user = req.user

    if (!user) {
      return next(
        new ApiError(401, "You must be signed in to continue.", "UNAUTHORIZED")
      )
    }

    if (user.status === "blocked") {
      return next(
        new ApiError(
          403,
          "Your account has been blocked. Please contact an administrator.",
          "ACCOUNT_BLOCKED"
        )
      )
    }

    if (!isUserRole(user.role)) {
      return next(
        new ApiError(
          403,
          "Your account role is unavailable. Please contact an administrator.",
          "ROLE_UNAVAILABLE"
        )
      )
    }

    if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
      return next(
        new ApiError(
          403,
          "You do not have permission to perform this action.",
          "FORBIDDEN"
        )
      )
    }

    return next()
  }
}
