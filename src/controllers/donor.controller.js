import { searchPublicDonors } from "../services/donor.service.js"
import { asyncHandler } from "../utils/api-error.js"

export const searchDonors = asyncHandler(async (req, res) => {
  const donors = await searchPublicDonors({
    bloodGroup: req.query.bloodGroup,
    district: req.query.district,
    upazila: req.query.upazila,
  })

  res.status(200).json({ donors, total: donors.length })
})
