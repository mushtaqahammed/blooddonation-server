import { Router } from "express"

import {
  getDonorDashboard,
  getOverview,
} from "../controllers/dashboard.controller.js"
import {
  authorizeRoles,
  requireAuth,
} from "../middleware/auth.js"

export const dashboardRouter = Router()

dashboardRouter.get(
  "/overview",
  requireAuth,
  authorizeRoles("admin", "volunteer"),
  getOverview
)
dashboardRouter.get(
  "/donor",
  requireAuth,
  authorizeRoles("donor"),
  getDonorDashboard
)
