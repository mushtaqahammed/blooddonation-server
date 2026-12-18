import {
  listUsersForAdmin,
  updateManagedUser,
} from "../services/user.service.js"
import { asyncHandler } from "../utils/api-error.js"

export const getUsers = asyncHandler(async (req, res) => {
  const users = await listUsersForAdmin({
    search: req.query.search,
    role: req.query.role,
    status: req.query.status,
  })

  res.status(200).json({ users })
})

export const updateUser = asyncHandler(async (req, res) => {
  const user = await updateManagedUser(req.user, req.params.id, req.body)
  res.status(200).json({ user })
})
