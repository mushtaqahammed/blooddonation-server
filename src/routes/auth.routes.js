import { Router } from "express"

import {
  getCurrentUser,
  signIn,
  signOut,
  signUp,
} from "../controllers/auth.controller.js"
import { requireAuth } from "../middleware/auth.js"

export const authRouter = Router()

authRouter.post("/sign-up", signUp)
authRouter.post("/sign-in", signIn)
authRouter.get("/me", requireAuth, getCurrentUser)
authRouter.post("/sign-out", signOut)
