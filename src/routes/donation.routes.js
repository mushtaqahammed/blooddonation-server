import { Router } from "express"

import {
  confirmDonation,
  createDonation,
  deleteDonation,
  getDonationRequest,
  getDonationRequests,
  getPublicDonationRequests,
  updateDonation,
} from "../controllers/donation.controller.js"
import {
  authorizeRoles,
  requireAuth,
} from "../middleware/auth.js"

export const donationRouter = Router()

// Public active request listing used by the public donation requests page.
donationRouter.get("/public", getPublicDonationRequests)

donationRouter.get(
  "/",
  requireAuth,
  authorizeRoles(),
  getDonationRequests
)
// Admin-only listing of every donation request in the system.
donationRouter.get(
  "/admin",
  requireAuth,
  authorizeRoles("admin"),
  getDonationRequests
)
donationRouter.get(
  "/:id",
  requireAuth,
  authorizeRoles(),
  getDonationRequest
)
donationRouter.post(
  "/",
  requireAuth,
  authorizeRoles("donor"),
  createDonation
)
donationRouter.post(
  "/:id/donate",
  requireAuth,
  authorizeRoles(),
  confirmDonation
)
donationRouter.patch(
  "/:id",
  requireAuth,
  authorizeRoles(),
  updateDonation
)
donationRouter.delete(
  "/:id",
  requireAuth,
  authorizeRoles(),
  deleteDonation
)
