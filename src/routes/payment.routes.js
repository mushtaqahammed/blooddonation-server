import { Router } from "express"

import {
  createCheckoutSession,
  getPayment,
  getPaymentBySession,
  getPaymentOptions,
  getPayments,
} from "../controllers/payment.controller.js"
import {
  authorizeRoles,
  requireAuth,
} from "../middleware/auth.js"

export const paymentRouter = Router()

paymentRouter.get("/options", getPaymentOptions)

paymentRouter.use(requireAuth, authorizeRoles())

paymentRouter.get("/", getPayments)
paymentRouter.post("/checkout-sessions", createCheckoutSession)
paymentRouter.get("/session/:sessionId", getPaymentBySession)
paymentRouter.get("/:id", getPayment)
