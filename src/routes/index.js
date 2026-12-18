import { Router } from "express"

import { authRouter } from "./auth.routes.js"
import { dashboardRouter } from "./dashboard.routes.js"
import { donationRouter } from "./donation.routes.js"
import { fundingRouter } from "./funding.routes.js"
import { uploadRouter } from "./upload.routes.js"
import { userRouter } from "./user.routes.js"

export const apiRouter = Router()

apiRouter.get("/health", (req, res) => {
  res.status(200).json({ status: "ok", service: "blooddonation-server" })
})
apiRouter.use("/auth", authRouter)
apiRouter.use("/users", userRouter)
apiRouter.use("/donation-requests", donationRouter)
apiRouter.use("/funding", fundingRouter)
apiRouter.use("/dashboard", dashboardRouter)
apiRouter.use("/uploads", uploadRouter)
