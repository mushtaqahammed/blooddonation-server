import {
  uploadImageToImgbb,
  validateImageFile,
} from "../services/upload.service.js"
import { ApiError, asyncHandler } from "../utils/api-error.js"

// Registration has no session yet, so this endpoint cannot require one. Keep
// it narrowly scoped (profile images only), strictly validated, and rate
// limited so the server-held ImgBB key cannot be used as a free public relay.
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000
const RATE_LIMIT_MAX = 6
const recentUploads = new Map()

function clientIp(req) {
  // Use Express's trust-proxy aware IP resolution instead of trusting a
  // client-supplied x-forwarded-for leftmost value, which can be spoofed to
  // bypass the rate limit.
  return req.ip || req.socket?.remoteAddress || "unknown"
}

function isAllowed(ip) {
  const now = Date.now()

  if (recentUploads.size > 500) {
    for (const [key, times] of recentUploads) {
      if (!times.some((time) => now - time < RATE_LIMIT_WINDOW_MS)) {
        recentUploads.delete(key)
      }
    }
  }

  const times = (recentUploads.get(ip) ?? []).filter(
    (time) => now - time < RATE_LIMIT_WINDOW_MS
  )

  if (times.length >= RATE_LIMIT_MAX) {
    recentUploads.set(ip, times)
    return false
  }

  times.push(now)
  recentUploads.set(ip, times)
  return true
}

export function uploadRateLimit(req, res, next) {
  if (!isAllowed(clientIp(req))) {
    return next(
      new ApiError(
        429,
        "Too many uploads. Please try again in a few minutes.",
        "RATE_LIMITED"
      )
    )
  }

  return next()
}

export const uploadProfileImage = asyncHandler(async (req, res) => {
  const file = validateImageFile(req.file)
  const { url, deleteUrl } = await uploadImageToImgbb(file)
  res.status(200).json({ url, deleteUrl })
})
