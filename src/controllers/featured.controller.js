import { getFeaturedContent } from "../services/featured.service.js"
import { asyncHandler } from "../utils/api-error.js"

export const getFeatured = asyncHandler(async (req, res) => {
  const featured = await getFeaturedContent()
  res.status(200).json(featured)
})
