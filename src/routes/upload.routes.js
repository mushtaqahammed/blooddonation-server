import { Router } from "express"
import multer from "multer"

import {
  uploadProfileImage,
  uploadRateLimit,
} from "../controllers/upload.controller.js"
import { MAX_IMAGE_BYTES } from "../services/upload.service.js"

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 1,
  },
})

export const uploadRouter = Router()

uploadRouter.post(
  "/profile-image",
  uploadRateLimit,
  upload.single("image"),
  uploadProfileImage
)
