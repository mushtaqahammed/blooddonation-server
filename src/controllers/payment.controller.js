import {
  createPaymentCheckoutSession,
  getUserPayment,
  getUserPaymentBySession,
  handleStripeWebhook,
  listPaymentOptions,
  listUserPayments,
} from "../services/payment.service.js"
import { asyncHandler } from "../utils/api-error.js"

export const getPaymentOptions = asyncHandler(async (req, res) => {
  res.status(200).json({ options: listPaymentOptions() })
})

export const createCheckoutSession = asyncHandler(async (req, res) => {
  const result = await createPaymentCheckoutSession(req.user, req.body)
  res.status(result.reused ? 200 : 201).json(result)
})

export const getPayments = asyncHandler(async (req, res) => {
  const payments = await listUserPayments(req.user)
  res.status(200).json({ payments })
})

export const getPayment = asyncHandler(async (req, res) => {
  const payment = await getUserPayment(req.user, req.params.id)
  res.status(200).json({ payment })
})

export const getPaymentBySession = asyncHandler(async (req, res) => {
  const payment = await getUserPaymentBySession(
    req.user,
    req.params.sessionId
  )
  res.status(200).json({ payment })
})

export const stripeWebhook = asyncHandler(async (req, res) => {
  const result = await handleStripeWebhook(
    req.body,
    req.headers["stripe-signature"]
  )
  res.status(200).json(result)
})
