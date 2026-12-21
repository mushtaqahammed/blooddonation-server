import {
  confirmDonationRequest,
  createDonationRequest,
  deleteDonationRequest,
  getDonationRequestForUser,
  listDonationRequestsForUser,
  listPublicActiveRequests,
  updateDonationRequest,
} from "../services/donation.service.js"
import { asyncHandler } from "../utils/api-error.js"

export const getDonationRequests = asyncHandler(async (req, res) => {
  const result = await listDonationRequestsForUser(req.user, {
    status: req.query.status,
    bloodGroup: req.query.bloodGroup,
    search: req.query.search,
    page: req.query.page,
    limit: req.query.limit,
  })

  res.status(200).json({
    requests: result.requests,
    pagination: result.pagination,
  })
})

export const getDonationRequest = asyncHandler(async (req, res) => {
  const request = await getDonationRequestForUser(req.user, req.params.id)
  res.status(200).json({ request })
})

export const createDonation = asyncHandler(async (req, res) => {
  const request = await createDonationRequest(req.user, req.body)
  res.status(201).json({ request })
})

export const confirmDonation = asyncHandler(async (req, res) => {
  const request = await confirmDonationRequest(req.user, req.params.id)
  res.status(200).json({ request })
})

export const updateDonation = asyncHandler(async (req, res) => {
  const request = await updateDonationRequest(req.user, req.params.id, req.body)
  res.status(200).json({ request })
})

export const deleteDonation = asyncHandler(async (req, res) => {
  await deleteDonationRequest(req.user, req.params.id)
  res.status(200).json({ success: true })
})

export const getPublicDonationRequests = asyncHandler(async (req, res) => {
  const requests = await listPublicActiveRequests(req.query.limit)
  res.status(200).json({ requests })
})
