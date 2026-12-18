import { Router } from "express"

import {
  getUsers,
  updateUser,
} from "../controllers/user.controller.js"
import {
  authorizeRoles,
  requireAuth,
} from "../middleware/auth.js"

export const userRouter = Router()

userRouter.get(
  "/",
  requireAuth,
  authorizeRoles("admin"),
  getUsers
)
userRouter.patch(
  "/:id",
  requireAuth,
  authorizeRoles("admin"),
  updateUser
)
