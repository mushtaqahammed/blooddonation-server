import { Router } from "express"

import { submitContactMessage } from "../controllers/contact.controller.js"

export const contactRouter = Router()

// Public endpoint used by the website contact form.
contactRouter.post("/", submitContactMessage)
