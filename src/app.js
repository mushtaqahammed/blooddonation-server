import cookieParser from "cookie-parser"
import cors from "cors"
import express from "express"

import { env } from "./config/env.js"
import { stripeWebhook } from "./controllers/payment.controller.js"
import { apiRouter } from "./routes/index.js"
import { errorHandler, notFoundHandler } from "./utils/api-error.js"

export const app = express()

app.disable("x-powered-by")
app.set("trust proxy", 1)

app.use(
  cors({
    origin(origin, callback) {
      // Allow server-to-server requests without an Origin header and only
      // configured browser origins.
      if (!origin || env.corsOrigins.includes(origin)) {
        callback(null, true)
        return
      }

      callback(null, false)
    },
    credentials: true,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
)
// Stripe requires the raw, unparsed request body for webhook signature
// verification, so this route must be registered before express.json().
app.post(
  "/api/payments/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
  stripeWebhook
)

app.use(cookieParser())
app.use(express.json({ limit: "100kb" }))

app.get("/", (req, res) => {
  res.status(200).json({
    name: "LifeDrop Blood Donation API",
    status: "ok",
    health: "/api/health",
  })
})

app.use("/api", apiRouter)
app.use(notFoundHandler)
app.use(errorHandler)
