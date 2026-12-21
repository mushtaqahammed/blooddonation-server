import { ObjectId } from "mongodb"

import { collections } from "../config/db.js"
import { isBloodGroup } from "../data/blood-groups.js"
import { isDistrictId } from "../data/bangladesh-geo.js"

const MAX_FEATURED_DONORS = 3
const FEATURED_DONOR_CANDIDATES = 12

/**
 * Public homepage featured content. Statistics are derived from the existing
 * users and donationRequests collections. Donor recognition only uses
 * completed requests that have a confirmed donor recorded, so no achievements
 * are fabricated when donation history is unavailable.
 */
export async function getFeaturedContent() {
  const { users, donationRequests } = collections()

  const [
    activeDonors,
    completedDonations,
    activeRequests,
    donorAggregation,
  ] = await Promise.all([
    users.countDocuments({ role: "donor", status: { $ne: "blocked" } }),
    donationRequests.countDocuments({ status: "done" }),
    donationRequests.countDocuments({
      status: { $in: ["pending", "inprogress"] },
    }),
    donationRequests
      .aggregate([
        {
          $match: {
            status: "done",
            confirmedDonorId: { $type: "string", $ne: "" },
          },
        },
        {
          $group: {
            _id: "$confirmedDonorId",
            completedDonations: { $sum: 1 },
            lastCompletedAt: { $max: "$updatedAt" },
          },
        },
        {
          $sort: {
            completedDonations: -1,
            lastCompletedAt: -1,
          },
        },
        { $limit: FEATURED_DONOR_CANDIDATES },
      ])
      .toArray(),
  ])

  const donorIds = donorAggregation
    .map((row) => row._id)
    .filter(
      (id) => typeof id === "string" && /^[0-9a-fA-F]{24}$/.test(id)
    )
    .map((id) => new ObjectId(id))

  const donorDocs =
    donorIds.length > 0
      ? await users
          .find(
            {
              _id: { $in: donorIds },
              role: "donor",
              status: { $ne: "blocked" },
            },
            {
              projection: {
                name: 1,
                image: 1,
                bloodGroup: 1,
                district: 1,
              },
            }
          )
          .toArray()
      : []

  const donorMap = new Map(
    donorDocs.map((doc) => [doc._id.toString(), doc])
  )

  const topDonors = donorAggregation
    .flatMap((row) => {
      const donor = donorMap.get(row._id)

      if (
        !donor ||
        !isBloodGroup(donor.bloodGroup) ||
        !isDistrictId(donor.district)
      ) {
        return []
      }

      return [
        {
          name: donor.name?.trim() || "LifeDrop Donor",
          image: donor.image ?? null,
          bloodGroup: donor.bloodGroup,
          district: donor.district,
          completedDonations: row.completedDonations,
        },
      ]
    })
    .slice(0, MAX_FEATURED_DONORS)

  return {
    stats: {
      activeDonors,
      completedDonations,
      activeRequests,
    },
    topDonors,
  }
}
