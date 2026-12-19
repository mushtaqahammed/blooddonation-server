import { Router } from "express"

import {
  createFunding,
  createFundingCheckout,
  deleteFunding,
  getFunding,
  getFundingSummaryController,
  getFundingTransactions,
  updateFunding,
} from "../controllers/funding.controller.js"
import {
  authorizeRoles,
  requireAuth,
} from "../middleware/auth.js"

export const fundingRouter = Router()

fundingRouter.get(
  "/transactions",
  requireAuth,
  authorizeRoles(),
  getFundingTransactions
)
fundingRouter.post(
  "/checkout-sessions",
  requireAuth,
  authorizeRoles(),
  createFundingCheckout
)
fundingRouter.get(
  "/summary",
  requireAuth,
  authorizeRoles("admin", "volunteer"),
  getFundingSummaryController
)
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
