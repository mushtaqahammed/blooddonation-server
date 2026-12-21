import { Router } from "express"

import { getFeatured } from "../controllers/featured.controller.js"

export const featuredRouter = Router()

featuredRouter.get("/", getFeatured)
