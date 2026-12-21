import { isBloodGroup } from "../data/blood-groups.js"
import {
  isDistrictId,
  isUpazilaId,
  isUpazilaInDistrict,
} from "../data/bangladesh-geo.js"
import { collections } from "../config/db.js"
import { ApiError } from "../utils/api-error.js"
import { serializePublicDonor } from "../utils/serializers.js"
import { readOptionalQueryString } from "../utils/validation.js"

const MAX_PUBLIC_DONOR_RESULTS = 60

/**
 * Public donor search. At least one filter is required so callers can never
 * list all donors. Only active accounts with the donor role are eligible;
 * blocked accounts are excluded using the same rules as authentication.
 */
export async function searchPublicDonors(filters = {}) {
  const bloodGroup = readOptionalQueryString(filters.bloodGroup, 8).toUpperCase()
  const district = readOptionalQueryString(filters.district, 16)
  const upazila = readOptionalQueryString(filters.upazila, 16)

  if (!bloodGroup && !district && !upazila) {
    throw new ApiError(
      400,
      "Please select at least one search filter.",
      "VALIDATION_ERROR"
    )
  }

  if (bloodGroup && !isBloodGroup(bloodGroup)) {
    throw new ApiError(
      400,
      "Please select a valid blood group.",
      "VALIDATION_ERROR"
    )
  }

  if (district && !isDistrictId(district)) {
    throw new ApiError(
      400,
      "Please select a valid district.",
      "VALIDATION_ERROR"
    )
  }

  if (upazila && !isUpazilaId(upazila)) {
    throw new ApiError(
      400,
      "Please select a valid upazila.",
      "VALIDATION_ERROR"
    )
  }

  if (district && upazila && !isUpazilaInDistrict(upazila, district)) {
    throw new ApiError(
      400,
      "Selected upazila does not belong to the selected district.",
      "INVALID_LOCATION"
    )
  }

  const query = {
    role: "donor",
    status: { $ne: "blocked" },
  }

  if (bloodGroup) {
    query.bloodGroup = bloodGroup
  }

  if (district) {
    query.district = district
  }

  if (upazila) {
    query.upazila = upazila
  }

  const { users } = collections()
  const docs = await users
    .find(query, {
      projection: {
        name: 1,
        image: 1,
        bloodGroup: 1,
        district: 1,
        upazila: 1,
        status: 1,
      },
    })
    .sort({ name: 1, _id: 1 })
    .limit(MAX_PUBLIC_DONOR_RESULTS)
    .toArray()

  return docs.map(serializePublicDonor)
}
