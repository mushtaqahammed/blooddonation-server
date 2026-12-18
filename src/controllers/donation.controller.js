import {
  createDonationRequest,
  deleteDonationRequest,
  listDonationRequestsForUser,
  listPublicActiveRequests,
  updateDonationRequest,
} from "../services/donation.service.js"
import { asyncHandler } from "../utils/api-error.js"

export const getDonationRequests = asyncHandler(async (req, res) => {
  const requests = await listDonationRequestsForUser(req.user, {
    status: req.query.status,
    bloodGroup: req.query.bloodGroup,
    search: req.query.search,
  })

  res.status(200).json({ requests })
})

export const createDonation = asyncHandler(async (req, res) => {
  const request = await createDonationRequest(req.user, req.body)
  res.status(201).json({ request })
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
  const requests = await listPublicActiveRequests(req.query.limit ?? 24)
  res.status(200).json({ requests })
})
