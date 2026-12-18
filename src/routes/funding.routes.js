import { Router } from "express"

import {
  createFunding,
  deleteFunding,
  getFunding,
  updateFunding,
} from "../controllers/funding.controller.js"
import {
  authorizeRoles,
  requireAuth,
} from "../middleware/auth.js"

export const fundingRouter = Router()

fundingRouter.get(
  "/",
  requireAuth,
  authorizeRoles("admin", "volunteer"),
  getFunding
)
fundingRouter.post(
  "/",
  requireAuth,
  authorizeRoles("admin"),
  createFunding
)
fundingRouter.patch(
  "/:id",
  requireAuth,
  authorizeRoles("admin"),
  updateFunding
)
fundingRouter.delete(
  "/:id",
  requireAuth,
  authorizeRoles("admin"),
  deleteFunding
)
