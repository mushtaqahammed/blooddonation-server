import {
  createFundingRecord,
  deleteFundingRecord,
  getFundingSummary,
  listFundingRecords,
  listFundingTransactions,
  updateFundingRecord,
} from "../services/funding.service.js"
import { createFundingCheckoutSession } from "../services/payment.service.js"
import { asyncHandler } from "../utils/api-error.js"

export const getFunding = asyncHandler(async (req, res) => {
  const [funding, summary] = await Promise.all([
    listFundingRecords(),
    getFundingSummary(),
  ])
  res.status(200).json({ funding, summary })
})

export const getFundingTransactions = asyncHandler(async (req, res) => {
  const result = await listFundingTransactions(req.query)
  res.status(200).json(result)
})

export const getFundingSummaryController = asyncHandler(async (req, res) => {
  const summary = await getFundingSummary()
  res.status(200).json({ summary })
})

export const createFundingCheckout = asyncHandler(async (req, res) => {
  const result = await createFundingCheckoutSession(req.user, req.body)
  res.status(result.reused ? 200 : 201).json(result)
})

export const createFunding = asyncHandler(async (req, res) => {
  const funding = await createFundingRecord(req.user, req.body)
  res.status(201).json({ funding })
})

export const updateFunding = asyncHandler(async (req, res) => {
  const funding = await updateFundingRecord(req.params.id, req.body)
  res.status(200).json({ funding })
})

export const deleteFunding = asyncHandler(async (req, res) => {
  await deleteFundingRecord(req.params.id)
  res.status(200).json({ success: true })
})
