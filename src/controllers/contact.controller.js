import { createContactMessage } from "../services/contact.service.js"
import { asyncHandler } from "../utils/api-error.js"

export const submitContactMessage = asyncHandler(async (req, res) => {
  await createContactMessage(req.body)
  res.status(201).json({ success: true })
})
