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
 * Public donor search. Every filter is required so callers can never list all
 * donors. Only active accounts with the donor role are eligible; blocked
 * accounts are excluded using the same rules as authentication.
 */
export async function searchPublicDonors(filters = {}) {
  const bloodGroup = readOptionalQueryString(filters.bloodGroup, 8).toUpperCase()
  const district = readOptionalQueryString(filters.district, 16)
  const upazila = readOptionalQueryString(filters.upazila, 16)

  if (!isBloodGroup(bloodGroup)) {
    throw new ApiError(
      400,
      "Please select a valid blood group.",
      "VALIDATION_ERROR"
    )
  }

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

  const { users } = collections()
  const docs = await users
    .find(
      {
        role: "donor",
        status: { $ne: "blocked" },
        bloodGroup,
        district,
        upazila,
      },
      {
        projection: {
          name: 1,
          bloodGroup: 1,
          district: 1,
          upazila: 1,
          status: 1,
        },
      }
    )
    .sort({ name: 1 })
    .limit(MAX_PUBLIC_DONOR_RESULTS)
    .toArray()

  return docs.map(serializePublicDonor)
}
