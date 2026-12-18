import { env } from "../config/env.js"
import { ApiError } from "../utils/api-error.js"

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024

export const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]

export function validateImageFile(file) {
  if (!file || !file.buffer || file.size === 0) {
    throw new ApiError(400, "Please choose an image file to upload.", "VALIDATION_ERROR")
  }

  if (!ALLOWED_IMAGE_TYPES.includes(file.mimetype)) {
    throw new ApiError(
      400,
      "Only JPG, PNG, WebP and GIF images are supported.",
      "VALIDATION_ERROR"
    )
  }

  if (file.size > MAX_IMAGE_BYTES) {
    throw new ApiError(413, "Images must be 5 MB or smaller.", "VALIDATION_ERROR")
  }

  return file
}

export async function uploadImageToImgbb(file) {
  if (!env.imgbbApiKey) {
    console.error("IMGBB_API_KEY is not configured.")
    throw new ApiError(500, "Image uploads are not configured.", "UPLOAD_NOT_CONFIGURED")
  }

  const body = new FormData()
  body.append("key", env.imgbbApiKey)
  body.append(
    "image",
    new Blob([file.buffer], { type: file.mimetype }),
    file.originalname || "profile-image"
  )

  try {
    const response = await fetch("https://api.imgbb.com/1/upload", {
      method: "POST",
      body,
    })

    const data = await response.json().catch(() => null)

    if (!response.ok || !data?.success || !data?.data?.url) {
      const message = data?.error?.message || "Image upload failed."
      console.error("ImgBB upload failed:", message)
      throw new ApiError(502, message, "UPLOAD_FAILED")
    }

    return {
      url: data.data.url,
      deleteUrl: data.data.delete_url ?? null,
    }
  } catch (error) {
    if (error instanceof ApiError) {
      throw error
    }

    console.error("Could not reach ImgBB:", error)
    throw new ApiError(502, "Image upload failed.", "UPLOAD_FAILED")
  }
}
