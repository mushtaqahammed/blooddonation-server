import { ObjectId } from "mongodb"

import { collections } from "../config/db.js"
import { ApiError } from "../utils/api-error.js"
import {
  isUserRole,
  isUserStatus,
  normalizeUserStatus,
  serializeUser,
} from "../utils/serializers.js"
import { readJsonBody } from "../utils/validation.js"

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function parseUserObjectId(id) {
  if (!ObjectId.isValid(id)) {
    throw new ApiError(404, "User not found.", "NOT_FOUND")
  }

  return new ObjectId(id)
}

async function countActiveAdmins(excludeId) {
  const { users } = collections()
  const filter = { role: "admin" }

  if (excludeId) {
    filter._id = { $ne: excludeId }
  }

  const admins = await users
    .find(filter, { projection: { status: 1 } })
    .toArray()

  return admins.filter((admin) => normalizeUserStatus(admin.status) !== "blocked")
    .length
}

export async function listUsersForAdmin(filters = {}) {
  const { users } = collections()
  const query = {}

  if (filters.role) {
    if (!isUserRole(filters.role)) {
      throw new ApiError(400, "Invalid role filter.", "VALIDATION_ERROR")
    }
    query.role = filters.role
  }

  if (filters.status) {
    if (!isUserStatus(filters.status)) {
      throw new ApiError(400, "Invalid status filter.", "VALIDATION_ERROR")
    }

    if (filters.status === "blocked") {
      query.status = "blocked"
    } else {
      query.$or = [
        { status: "active" },
        { status: { $exists: false } },
        { status: null },
      ]
    }
  }

  if (filters.search?.trim()) {
    const regex = { $regex: escapeRegex(filters.search.trim()), $options: "i" }
    const searchFilter = {
      $or: [{ name: regex }, { email: regex }],
    }

    if (query.$or) {
      query.$and = [{ $or: query.$or }, searchFilter]
      delete query.$or
    } else {
      Object.assign(query, searchFilter)
    }
  }

  const docs = await users
    .find(query)
    .sort({ createdAt: -1 })
    .limit(300)
    .toArray()

  return docs.map(serializeUser)
}

export async function updateManagedUser(actingAdmin, targetId, rawBody) {
  const body = readJsonBody(rawBody)
  const { users } = collections()
  const targetObjectId = parseUserObjectId(targetId)
  const target = await users.findOne({ _id: targetObjectId })

  if (!target) {
    throw new ApiError(404, "User not found.", "NOT_FOUND")
  }

  const update = {}

  if (body.role !== undefined) {
    if (!isUserRole(body.role)) {
      throw new ApiError(400, "Please select a valid role.", "VALIDATION_ERROR")
    }
    update.role = body.role
  }

  if (body.status !== undefined) {
    if (!isUserStatus(body.status)) {
      throw new ApiError(400, "Please select a valid status.", "VALIDATION_ERROR")
    }
    update.status = body.status
  }

  if (!update.role && !update.status) {
    throw new ApiError(400, "No changes were provided.", "VALIDATION_ERROR")
  }

  if (targetId === actingAdmin.id) {
    if (update.role && update.role !== actingAdmin.role) {
      throw new ApiError(
        400,
        "You cannot change your own role.",
        "SELF_UPDATE_FORBIDDEN"
      )
    }

    if (update.status === "blocked") {
      throw new ApiError(
        400,
        "You cannot block your own account.",
        "SELF_UPDATE_FORBIDDEN"
      )
    }
  }

  const targetIsAdmin =
    target.role === "admin" && normalizeUserStatus(target.status) !== "blocked"
  const removesActiveAdmin =
    targetIsAdmin &&
    ((update.role && update.role !== "admin") || update.status === "blocked")

  if (removesActiveAdmin) {
    const otherActiveAdmins = await countActiveAdmins(targetObjectId)

    if (otherActiveAdmins === 0) {
      throw new ApiError(
        400,
        "At least one active admin account must remain.",
        "LAST_ADMIN"
      )
    }
  }

  await users.updateOne(
    { _id: targetObjectId },
    { $set: { ...update, updatedAt: new Date() } }
  )

  return serializeUser({ ...target, ...update })
}
