import { Router } from "express"

import { authRouter } from "./auth.routes.js"
import { chatRouter } from "./chat.routes.js"
import { contactRouter } from "./contact.routes.js"
import { dashboardRouter } from "./dashboard.routes.js"
import { donationRouter } from "./donation.routes.js"
import { donorRouter } from "./donor.routes.js"
import { featuredRouter } from "./featured.routes.js"
import { fundingRouter } from "./funding.routes.js"
import { paymentRouter } from "./payment.routes.js"
import { uploadRouter } from "./upload.routes.js"
import { userRouter } from "./user.routes.js"

export const apiRouter = Router()

apiRouter.get("/health", (req, res) => {
  res.status(200).json({ status: "ok", service: "blooddonation-server" })
})
apiRouter.use("/auth", authRouter)
apiRouter.use("/users", userRouter)
apiRouter.use("/donation-requests", donationRouter)
apiRouter.use("/donors", donorRouter)
apiRouter.use("/featured", featuredRouter)
apiRouter.use("/funding", fundingRouter)
apiRouter.use("/payments", paymentRouter)
apiRouter.use("/dashboard", dashboardRouter)
apiRouter.use("/uploads", uploadRouter)
apiRouter.use("/contact", contactRouter)
apiRouter.use("/chat", chatRouter)
