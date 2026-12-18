import {
  createFundingRecord,
  deleteFundingRecord,
  listFundingRecords,
  updateFundingRecord,
} from "../services/funding.service.js"
import { asyncHandler } from "../utils/api-error.js"

export const getFunding = asyncHandler(async (req, res) => {
  const funding = await listFundingRecords()
  res.status(200).json({ funding })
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
