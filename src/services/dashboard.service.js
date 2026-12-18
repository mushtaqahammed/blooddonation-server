import { collections } from "../config/db.js"
import { listRecentRequestsForDonor } from "./donation.service.js"

const DONATION_STATUSES = ["pending", "inprogress", "done", "canceled"]

function getLastSixMonths() {
  const now = new Date()
  const months = []

  for (let offset = 5; offset >= 0; offset -= 1) {
    const start = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1)
    )

    months.push({
      key: `${start.getUTCFullYear()}-${String(
        start.getUTCMonth() + 1
      ).padStart(2, "0")}`,
      label: start.toLocaleString("en-US", {
        month: "short",
        timeZone: "UTC",
      }),
      start,
    })
  }

  return months
}

function emptyStatusCounts() {
  return { pending: 0, inprogress: 0, done: 0, canceled: 0 }
}

export async function getOverviewStats() {
  const { users, donationRequests, funding } = collections()
  const months = getLastSixMonths()
  const rangeStart = months[0].start

  const [
    totalDonors,
    totalVolunteers,
    totalAdmins,
    totalRequests,
    statusAggregation,
    fundingAggregation,
    monthlyAggregation,
    bloodGroupAggregation,
  ] = await Promise.all([
    users.countDocuments({ role: "donor", status: { $ne: "blocked" } }),
    users.countDocuments({ role: "volunteer", status: { $ne: "blocked" } }),
    users.countDocuments({ role: "admin", status: { $ne: "blocked" } }),
    donationRequests.countDocuments({}),
    donationRequests
      .aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }])
      .toArray(),
    funding
      .aggregate([
        {
          $group: {
            _id: null,
            total: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    donationRequests
      .aggregate([
        { $match: { createdAt: { $gte: rangeStart } } },
        {
          $group: {
            _id: {
              $dateToString: {
                format: "%Y-%m",
                date: "$createdAt",
                timezone: "UTC",
              },
            },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    users
      .aggregate([
        {
          $match: {
            role: "donor",
            status: { $ne: "blocked" },
            bloodGroup: { $exists: true, $nin: ["", null] },
          },
        },
        { $group: { _id: "$bloodGroup", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ])
      .toArray(),
  ])

  const statusCounts = emptyStatusCounts()

  for (const row of statusAggregation) {
    if (DONATION_STATUSES.includes(row._id)) {
      statusCounts[row._id] = row.count
    }
  }

  const monthlyMap = new Map(
    monthlyAggregation.map((row) => [row._id, row.count])
  )
  const monthlyRequests = months.map((month) => ({
    label: month.label,
    count: monthlyMap.get(month.key) ?? 0,
  }))

  const totalFunding = fundingAggregation[0]

  return {
    totalDonors,
    totalVolunteers,
    totalAdmins,
    totalRequests,
    pendingRequests: statusCounts.pending,
    inProgressRequests: statusCounts.inprogress,
    completedRequests: statusCounts.done,
    canceledRequests: statusCounts.canceled,
    totalFunding: totalFunding?.total ?? 0,
    totalFundingRecords: totalFunding?.count ?? 0,
    statusCounts,
    monthlyRequests,
    bloodGroupCounts: bloodGroupAggregation
      .filter((row) => typeof row._id === "string" && row._id.length > 0)
      .map((row) => ({ bloodGroup: row._id, count: row.count })),
  }
}

export async function getAdminStats() {
  const { users, donationRequests, funding } = collections()

  const [totalDonors, totalRequests, fundingAggregation] = await Promise.all([
    users.countDocuments({ role: "donor", status: { $ne: "blocked" } }),
    donationRequests.countDocuments({}),
    funding
      .aggregate([
        {
          $group: {
            _id: null,
            total: { $sum: "$amount" },
            count: { $sum: 1 },
          },
        },
      ])
      .toArray(),
  ])

  const fundingSummary = fundingAggregation[0]

  return {
    totalDonors,
    totalFunding: fundingSummary?.total ?? 0,
    totalFundingRecords: fundingSummary?.count ?? 0,
    totalRequests,
  }
}

export async function getDonorStats(donorId) {
  const { donationRequests } = collections()
  const [statusAggregation, recentRequests] = await Promise.all([
    donationRequests
      .aggregate([
        { $match: { donorId } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ])
      .toArray(),
    listRecentRequestsForDonor(donorId, 3),
  ])

  const counts = emptyStatusCounts()

  for (const row of statusAggregation) {
    if (DONATION_STATUSES.includes(row._id)) {
      counts[row._id] = row.count
    }
  }

  return {
    total:
      counts.pending + counts.inprogress + counts.done + counts.canceled,
    pending: counts.pending,
    inprogress: counts.inprogress,
    done: counts.done,
    canceled: counts.canceled,
    recentRequests,
  }
}
