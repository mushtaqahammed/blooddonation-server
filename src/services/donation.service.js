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
  readJsonBody,
  readOptionalString,
  readRequiredString,
  validateDateOnly,
} from "../utils/validation.js"
import { serializeDonation } from "../utils/serializers.js"

const DONATION_STATUSES = ["inprogress", "done", "canceled"]
const URGENCY_LEVELS = ["normal", "urgent", "critical"]

function isDonationStatus(value) {
  return typeof value === "string" && DONATION_STATUSES.includes(value)
}

function isUrgencyLevel(value) {
  return typeof value === "string" && URGENCY_LEVELS.includes(value)
}

function parseObjectId(id) {
  if (!ObjectId.isValid(id)) {
    throw new ApiError(404, "Donation request not found.", "NOT_FOUND")
  }

  return new ObjectId(id)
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
    "Hospital or location",
    160
  )
  const contactNumber =
    typeof source.contactNumber === "string" ? source.contactNumber.trim() : ""

  if (!CONTACT_PATTERN.test(contactNumber)) {
    throw new ApiError(
      400,
      "Please enter a valid contact number.",
      "VALIDATION_ERROR"
    )
  }

  const neededDate = validateDateOnly(source.neededDate, "Needed date")
  const urgency = isUrgencyLevel(source.urgency) ? source.urgency : "normal"
  const notes = readOptionalString(source.notes, 600)

  return {
    recipientName,
    bloodGroup: bloodGroupValue,
    district,
    upazila,
    hospitalName,
    contactNumber,
    neededDate,
    urgency,
    notes,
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

  if (filters.search?.trim()) {
    const escaped = filters.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const regex = { $regex: escaped, $options: "i" }
    query.$or = [
      { recipientName: regex },
      { hospitalName: regex },
      { donorName: regex },
      { contactNumber: regex },
    ]
  }

  const docs = await donationRequests
    .find(query)
    .sort({ createdAt: -1 })
    .limit(200)
    .toArray()

  return docs.map(serializeDonation)
}

export async function createDonationRequest(user, rawBody) {
  const body = readJsonBody(rawBody)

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
  const doc = {
    _id: new ObjectId(),
    donorId: user.id,
    donorName: user.name,
    donorEmail: user.email,
    ...fields,
    status: "inprogress",
    createdAt: now,
    updatedAt: now,
  }

  await donationRequests.insertOne(doc)
  return serializeDonation(doc)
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

  const hasStatus = Object.prototype.hasOwnProperty.call(body, "status")
  let nextStatus = existing.status

  if (hasStatus) {
    if (!isDonationStatus(body.status)) {
      throw new ApiError(400, "Please select a valid status.", "VALIDATION_ERROR")
    }

    if (user.role === "donor" && body.status !== existing.status) {
      if (existing.status !== "inprogress") {
        throw new ApiError(
          400,
          "Only in-progress requests can be marked as done or canceled.",
          "INVALID_STATUS_TRANSITION"
        )
      }

      if (body.status !== "done" && body.status !== "canceled") {
        throw new ApiError(
          400,
          "Donors can only mark an in-progress request as done or canceled.",
          "INVALID_STATUS_TRANSITION"
        )
      }
    }

    nextStatus = body.status
  }

  const fieldKeys = [
    "recipientName",
    "bloodGroup",
    "district",
    "upazila",
    "hospitalName",
    "contactNumber",
    "neededDate",
    "urgency",
    "notes",
  ]
  const hasFieldUpdates = fieldKeys.some((key) =>
    Object.prototype.hasOwnProperty.call(body, key)
  )

  if (!hasStatus && !hasFieldUpdates) {
    throw new ApiError(400, "No changes were provided.", "VALIDATION_ERROR")
  }

  let updatedFields

  if (user.role === "volunteer") {
    updatedFields = undefined
  } else {
    const merged = {
      recipientName: existing.recipientName,
      bloodGroup: existing.bloodGroup,
      district: existing.district,
      upazila: existing.upazila,
      hospitalName: existing.hospitalName,
      contactNumber: existing.contactNumber,
      neededDate: existing.neededDate,
      urgency: existing.urgency,
      notes: existing.notes,
    }

    for (const key of fieldKeys) {
      if (Object.prototype.hasOwnProperty.call(body, key)) {
        merged[key] = body[key]
      }
    }

    updatedFields = hasFieldUpdates
      ? validateDonationFields(merged)
      : undefined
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

export async function listPublicActiveRequests(limit = 20) {
  const { donationRequests } = collections()
  const boundedLimit = Math.min(Math.max(Number(limit) || 20, 1), 100)
  const docs = await donationRequests
    .find({ status: "inprogress" })
    .sort({ createdAt: -1 })
    .limit(boundedLimit)
    .toArray()

  return docs.map(serializeDonation)
}
