import { ObjectId } from "mongodb"

import { ApiError } from "./api-error.js"
import { isBloodGroup } from "../data/blood-groups.js"
import {
  isDistrictId,
  isUpazilaId,
  isUpazilaInDistrict,
} from "../data/bangladesh-geo.js"

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const CONTACT_PATTERN = /^\+?[0-9][0-9\s-]{7,17}$/
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const TIME_ONLY_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
const PUBLIC_REGISTRATION_ROLES = ["donor", "volunteer"]

export function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

export function readEmail(value) {
  const email = typeof value === "string" ? value.trim().toLowerCase() : ""

  if (!email || !EMAIL_PATTERN.test(email) || email.length > 254) {
    throw new ApiError(
      400,
      "Please enter a valid email address.",
      "INVALID_EMAIL"
    )
  }

  return email
}

export function readJsonBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ApiError(
      400,
      "Request body must be a JSON object.",
      "INVALID_BODY"
    )
  }

  return body
}

export function readRequiredString(value, fieldLabel, maxLength) {
  if (typeof value !== "string" || !value.trim()) {
    throw new ApiError(400, `${fieldLabel} is required.`, "VALIDATION_ERROR")
  }

  const trimmed = value.trim()

  if (trimmed.length > maxLength) {
    throw new ApiError(
      400,
      `${fieldLabel} must be at most ${maxLength} characters.`,
      "VALIDATION_ERROR"
    )
  }

  return trimmed
}

export function readOptionalString(value, maxLength) {
  if (value === undefined || value === null) {
    return ""
  }

  if (typeof value !== "string") {
    throw new ApiError(400, "Invalid text value.", "VALIDATION_ERROR")
  }

  const trimmed = value.trim()

  if (trimmed.length > maxLength) {
    throw new ApiError(
      400,
      `Text value must be at most ${maxLength} characters.`,
      "VALIDATION_ERROR"
    )
  }

  return trimmed
}

export function readOptionalQueryString(value, maxLength = 100) {
  if (value === undefined || value === null) {
    return ""
  }

  if (typeof value !== "string") {
    throw new ApiError(400, "Invalid query parameter.", "VALIDATION_ERROR")
  }

  const trimmed = value.trim()

  if (trimmed.length > maxLength) {
    throw new ApiError(
      400,
      `Query parameter must be at most ${maxLength} characters.`,
      "VALIDATION_ERROR"
    )
  }

  return trimmed
}

export function validateDateOnly(value, fieldLabel) {
  if (typeof value !== "string" || !DATE_ONLY_PATTERN.test(value)) {
    throw new ApiError(
      400,
      `${fieldLabel} must be a valid date.`,
      "VALIDATION_ERROR"
    )
  }

  const date = new Date(`${value}T00:00:00Z`)

  // Reject dates that JavaScript silently normalizes (for example Feb 31).
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value
  ) {
    throw new ApiError(
      400,
      `${fieldLabel} must be a valid date.`,
      "VALIDATION_ERROR"
    )
  }

  return value
}

export function validateTimeOnly(value, fieldLabel) {
  if (typeof value !== "string" || !TIME_ONLY_PATTERN.test(value)) {
    throw new ApiError(
      400,
      `${fieldLabel} must be a valid time in HH:MM format.`,
      "VALIDATION_ERROR"
    )
  }

  return value
}

export function isValidObjectId(id) {
  return typeof id === "string" && /^[a-f\d]{24}$/i.test(id)
}

export function parseObjectId(id, message = "Resource not found.") {
  if (!isValidObjectId(id)) {
    throw new ApiError(404, message, "NOT_FOUND")
  }

  return new ObjectId(id)
}

export function parsePositiveInteger(value, fallback) {
  const parsed = Number.parseInt(value, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export function validateRegistrationFields(body) {
  const name = readRequiredString(body.name, "Full name", 120)
  const email = readEmail(body.email)

  const password = typeof body.password === "string" ? body.password : ""

  if (password.length < 8) {
    throw new ApiError(
      400,
      "Password must be at least 8 characters long.",
      "PASSWORD_TOO_SHORT"
    )
  }

  if (password.length > 128) {
    throw new ApiError(
      400,
      "Password must be at most 128 characters long.",
      "PASSWORD_TOO_LONG"
    )
  }

  const requestedRole =
    body.role === undefined || body.role === null || body.role === ""
      ? "donor"
      : body.role

  if (requestedRole === "admin") {
    throw new ApiError(
      403,
      "Admin accounts cannot be registered publicly. Please choose Donor or Volunteer.",
      "ADMIN_REGISTRATION_FORBIDDEN"
    )
  }

  if (
    typeof requestedRole !== "string" ||
    !PUBLIC_REGISTRATION_ROLES.includes(requestedRole)
  ) {
    throw new ApiError(400, "Please select a valid role.", "VALIDATION_ERROR")
  }

  const role = requestedRole
  const bloodGroup = body.bloodGroup

  if (!isBloodGroup(bloodGroup)) {
    throw new ApiError(
      400,
      "Please select a valid blood group.",
      "VALIDATION_ERROR"
    )
  }

  const district = typeof body.district === "string" ? body.district : ""
  const upazila = typeof body.upazila === "string" ? body.upazila : ""

  if (!isDistrictId(district)) {
    throw new ApiError(
      400,
      "Please select a valid district.",
      "VALIDATION_ERROR"
    )
  }

  if (!isUpazilaId(upazila) || !isUpazilaInDistrict(upazila, district)) {
    throw new ApiError(
      400,
      "Selected upazila does not belong to the selected district.",
      "INVALID_LOCATION"
    )
  }

  let image = null

  if (body.image !== undefined && body.image !== null && body.image !== "") {
    if (typeof body.image !== "string") {
      throw new ApiError(
        400,
        "Invalid profile image URL.",
        "VALIDATION_ERROR"
      )
    }

    const trimmedImage = body.image.trim()

    if (trimmedImage.length > 2048 || !/^https?:\/\//i.test(trimmedImage)) {
      throw new ApiError(
        400,
        "Invalid profile image URL.",
        "VALIDATION_ERROR"
      )
    }

    image = trimmedImage
  }

  return {
    name,
    email,
    password,
    role,
    bloodGroup,
    district,
    upazila,
    image,
  }
}
