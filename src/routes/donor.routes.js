import { Router } from "express"

import { searchDonors } from "../controllers/donor.controller.js"

export const donorRouter = Router()

// Public search endpoint used by the donor search page.
donorRouter.get("/search", searchDonors)
