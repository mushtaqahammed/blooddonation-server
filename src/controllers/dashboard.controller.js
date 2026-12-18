import {
  getAdminStats,
  getDonorStats,
  getOverviewStats,
} from "../services/dashboard.service.js"
import { asyncHandler } from "../utils/api-error.js"

export const getOverview = asyncHandler(async (req, res) => {
  const stats = await getOverviewStats()
  res.status(200).json({ stats })
})

export const getAdminDashboard = asyncHandler(async (req, res) => {
  const stats = await getAdminStats()
  res.status(200).json({ stats })
})

export const getDonorDashboard = asyncHandler(async (req, res) => {
  const stats = await getDonorStats(req.user.id)
  res.status(200).json({ stats })
})
