import { ObjectId } from "mongodb"

import { collections } from "../config/db.js"
import { ApiError } from "../utils/api-error.js"
import { isBloodGroup } from "../data/blood-groups.js"
import {
  isDistrictId,
  isUpazilaId,
  isUpazilaInDistrict,
} from "../data/bangladesh-geo.js"
import {
  CONTACT_PATTERN,
  isValidObjectId,
  readJsonBody,
  readOptionalQueryString,
  readRequiredString,
  validateDateOnly,
  validateTimeOnly,
} from "../utils/validation.js"
import {
  serializeDonation,
  serializePublicDonation,
} from "../utils/serializers.js"

const DONATION_STATUSES = ["pending", "inprogress", "done", "canceled"]
const URGENCY_LEVELS = ["normal", "urgent", "critical"]
const STATUS_TRANSITIONS = {
  pending: ["inprogress", "canceled"],
  inprogress: ["done", "canceled"],
  done: [],
  canceled: [],
}

function isDonationStatus(value) {
  return typeof value === "string" && DONATION_STATUSES.includes(value)
}

function isUrgencyLevel(value) {
  return typeof value === "string" && URGENCY_LEVELS.includes(value)
}

function hasOwn(source, key) {
  return Object.prototype.hasOwnProperty.call(source, key)
}

function parseObjectId(id) {
  if (!isValidObjectId(id)) {
    throw new ApiError(404, "Donation request not found.", "NOT_FOUND")
  }

  return new ObjectId(id)
}

function parsePositiveInteger(value, fallback) {
  const parsed = Number.parseInt(value, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function validateDonationFields(source) {
  const recipientName = readRequiredString(
    source.recipientName,
    "Recipient name",
    120
  )
  const bloodGroupValue = source.bloodGroup

  if (!isBloodGroup(bloodGroupValue)) {
    throw new ApiError(400, "Please select a valid blood group.", "VALIDATION_ERROR")
  }

  const district = typeof source.district === "string" ? source.district : ""
  const upazila = typeof source.upazila === "string" ? source.upazila : ""

  if (!isDistrictId(district)) {
    throw new ApiError(400, "Please select a valid district.", "VALIDATION_ERROR")
  }

  if (!isUpazilaId(upazila) || !isUpazilaInDistrict(upazila, district)) {
    throw new ApiError(
      400,
      "Selected upazila does not belong to the selected district.",
      "INVALID_LOCATION"
    )
  }

  const hospitalName = readRequiredString(
    source.hospitalName,
    "Hospital name",
    160
  )
  const address = readRequiredString(
    source.address ?? source.fullAddress,
    "Full address",
    300
  )
  const donationDate = validateDateOnly(
    source.donationDate ?? source.neededDate,
    "Donation date"
  )
  const donationTime = validateTimeOnly(source.donationTime, "Donation time")
  const message = readRequiredString(
    source.message ?? source.notes,
    "Request message",
    1000
  )

  let contactNumber = ""

  if (source.contactNumber !== undefined && source.contactNumber !== null) {
    if (typeof source.contactNumber !== "string") {
      throw new ApiError(
        400,
        "Please enter a valid contact number.",
        "VALIDATION_ERROR"
      )
    }

    const trimmedContact = source.contactNumber.trim()

    if (trimmedContact) {
      if (!CONTACT_PATTERN.test(trimmedContact)) {
        throw new ApiError(
          400,
          "Please enter a valid contact number.",
          "VALIDATION_ERROR"
        )
      }
      contactNumber = trimmedContact
    }
  }

  let urgency = "normal"

  if (source.urgency !== undefined && source.urgency !== null && source.urgency !== "") {
    if (!isUrgencyLevel(source.urgency)) {
      throw new ApiError(400, "Please select a valid urgency level.", "VALIDATION_ERROR")
    }
    urgency = source.urgency
  }

  return {
    recipientName,
    bloodGroup: bloodGroupValue,
    district,
    upazila,
    hospitalName,
    address,
    donationDate,
    donationTime,
    message,
    contactNumber,
    urgency,
  }
}

function assertCanAccessDonation(user, doc) {
  if (user.role === "donor" && doc.donorId !== user.id) {
    throw new ApiError(
      403,
      "You can only manage your own donation requests.",
      "FORBIDDEN"
    )
  }
}

async function findDonationDoc(id) {
  const { donationRequests } = collections()
  const doc = await donationRequests.findOne({ _id: parseObjectId(id) })

  if (!doc) {
    throw new ApiError(404, "Donation request not found.", "NOT_FOUND")
  }

  return doc
}

export async function listDonationRequestsForUser(user, filters = {}) {
  const { donationRequests } = collections()
  const query = {}

  if (user.role === "donor") {
    query.donorId = user.id
  }

  if (filters.status) {
    if (!isDonationStatus(filters.status)) {
      throw new ApiError(400, "Invalid status filter.", "VALIDATION_ERROR")
    }
    query.status = filters.status
  }

  if (filters.bloodGroup) {
    if (!isBloodGroup(filters.bloodGroup)) {
      throw new ApiError(400, "Invalid blood group filter.", "VALIDATION_ERROR")
    }
    query.bloodGroup = filters.bloodGroup
  }

  const search = readOptionalQueryString(filters.search)

  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const regex = { $regex: escaped, $options: "i" }
    query.$or = [
      { recipientName: regex },
      { hospitalName: regex },
      { donorName: regex },
      { contactNumber: regex },
      { address: regex },
      { message: regex },
    ]
  }

  const page = parsePositiveInteger(filters.page, 1)
  const limit = Math.min(parsePositiveInteger(filters.limit, 50), 200)
  const skip = (page - 1) * limit

  const [docs, total] = await Promise.all([
    donationRequests
      .find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .toArray(),
    donationRequests.countDocuments(query),
  ])

  return {
    requests: docs.map(serializeDonation),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  }
}

export async function getDonationRequestForUser(user, id) {
  const existing = await findDonationDoc(id)
  // Any authenticated active user may view request details so they can donate.
  return serializeDonation(existing)
}

export async function createDonationRequest(user, rawBody) {
  const body = readJsonBody(rawBody)

  if (user.status === "blocked") {
    throw new ApiError(
      403,
      "Your account has been blocked. Please contact an administrator.",
      "ACCOUNT_BLOCKED"
    )
  }

  if (user.role !== "donor") {
    throw new ApiError(
      403,
      "Only donors can create donation requests.",
      "FORBIDDEN"
    )
  }

  const fields = validateDonationFields(body)
  const { donationRequests } = collections()
  const now = new Date()
  // Donor identity and default status always come from the server.
  const doc = {
    _id: new ObjectId(),
    donorId: user.id,
    donorName: user.name,
    donorEmail: user.email,
    ...fields,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  }

  await donationRequests.insertOne(doc)
  return serializeDonation(doc)
}

export async function confirmDonationRequest(user, id) {
  const objectId = parseObjectId(id)
  const { donationRequests } = collections()
  const now = new Date()
  // The status condition makes claiming a request atomic: only one donor can
  // move a request from pending to inprogress.
  const updated = await donationRequests.findOneAndUpdate(
    { _id: objectId, status: "pending" },
    {
      $set: {
        confirmedDonorId: user.id,
        confirmedDonorName: user.name,
        confirmedDonorEmail: user.email,
        status: "inprogress",
        updatedAt: now,
      },
    },
    { returnDocument: "after" }
  )

  if (!updated) {
    const existing = await donationRequests.findOne({ _id: objectId })

    if (!existing) {
      throw new ApiError(404, "Donation request not found.", "NOT_FOUND")
    }

    throw new ApiError(
      409,
      "This donation request is no longer available. It may have already been claimed by another donor.",
      "DONATION_REQUEST_UNAVAILABLE"
    )
  }

  return serializeDonation(updated)
}

export async function updateDonationRequest(user, id, rawBody) {
  const body = readJsonBody(rawBody)
  const { donationRequests } = collections()
  const existing = await findDonationDoc(id)
  assertCanAccessDonation(user, existing)

  if (user.role === "volunteer") {
    const keys = Object.keys(body).filter((key) => body[key] !== undefined)

    if (keys.length === 0 || keys.some((key) => key !== "status")) {
      throw new ApiError(
        403,
        "Volunteers can only update the donation request status.",
        "FORBIDDEN"
      )
    }
  }

  const hasStatus = hasOwn(body, "status")
  let nextStatus = existing.status ?? "pending"

  if (hasStatus) {
    if (!isDonationStatus(body.status)) {
      throw new ApiError(400, "Please select a valid status.", "VALIDATION_ERROR")
    }

    if (body.status !== nextStatus) {
      if (user.role === "donor") {
        if (
          nextStatus !== "inprogress" ||
          (body.status !== "done" && body.status !== "canceled")
        ) {
          throw new ApiError(
            400,
            "Only in-progress requests can be marked as done or canceled.",
            "INVALID_STATUS_TRANSITION"
          )
        }
      } else {
        const allowedTransitions = STATUS_TRANSITIONS[nextStatus] ?? []

        if (!allowedTransitions.includes(body.status)) {
          throw new ApiError(
            400,
            `Cannot change status from ${nextStatus} to ${body.status}.`,
            "INVALID_STATUS_TRANSITION"
          )
        }
      }
    }

    nextStatus = body.status
  }

  const merged = {
    recipientName: existing.recipientName,
    bloodGroup: existing.bloodGroup,
    district: existing.district,
    upazila: existing.upazila,
    hospitalName: existing.hospitalName,
    address: existing.address ?? existing.fullAddress ?? "",
    donationDate: existing.donationDate ?? existing.neededDate ?? "",
    donationTime: existing.donationTime ?? "",
    message: existing.message ?? existing.notes ?? "",
    contactNumber: existing.contactNumber ?? "",
    urgency: existing.urgency ?? "normal",
  }
  let hasFieldUpdates = false

  const directFields = [
    "recipientName",
    "bloodGroup",
    "district",
    "upazila",
    "hospitalName",
    "donationTime",
    "contactNumber",
    "urgency",
  ]

  for (const key of directFields) {
    if (hasOwn(body, key)) {
      merged[key] = body[key]
      hasFieldUpdates = true
    }
  }

  if (hasOwn(body, "address") || hasOwn(body, "fullAddress")) {
    merged.address = hasOwn(body, "address") ? body.address : body.fullAddress
    hasFieldUpdates = true
  }

  if (hasOwn(body, "donationDate") || hasOwn(body, "neededDate")) {
    merged.donationDate = hasOwn(body, "donationDate")
      ? body.donationDate
      : body.neededDate
    hasFieldUpdates = true
  }

  if (hasOwn(body, "message") || hasOwn(body, "notes")) {
    merged.message = hasOwn(body, "message") ? body.message : body.notes
    hasFieldUpdates = true
  }

  if (!hasStatus && !hasFieldUpdates) {
    throw new ApiError(400, "No changes were provided.", "VALIDATION_ERROR")
  }

  let updatedFields

  if (user.role === "volunteer") {
    updatedFields = undefined
  } else if (hasFieldUpdates) {
    updatedFields = validateDonationFields(merged)
  }

  const update = {
    status: nextStatus,
    updatedAt: new Date(),
    ...(updatedFields ?? {}),
  }

  await donationRequests.updateOne({ _id: existing._id }, { $set: update })

  return serializeDonation({ ...existing, ...update })
}

export async function deleteDonationRequest(user, id) {
  if (user.role === "volunteer") {
    throw new ApiError(
      403,
      "Volunteers cannot delete donation requests.",
      "FORBIDDEN"
    )
  }

  const { donationRequests } = collections()
  const existing = await findDonationDoc(id)
  assertCanAccessDonation(user, existing)
  await donationRequests.deleteOne({ _id: existing._id })
}

export async function listRecentRequestsForDonor(donorId, limit = 3) {
  const { donationRequests } = collections()
  const docs = await donationRequests
    .find({ donorId })
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray()

  return docs.map(serializeDonation)
}

export async function listPublicActiveRequests(limit) {
  const { donationRequests } = collections()
  const query = donationRequests
    .find({ status: "pending" })
    .sort({ createdAt: -1 })

  if (limit !== undefined) {
    const rawLimit =
      typeof limit === "string" || typeof limit === "number"
        ? Number(limit)
        : NaN
    const boundedLimit = Math.min(
      Math.max(Number.isFinite(rawLimit) ? rawLimit : 20, 1),
      1000
    )
    query.limit(boundedLimit)
  }

  const docs = await query.toArray()

  return docs.map(serializePublicDonation)
}
