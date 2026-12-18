import {
  listUsersForAdmin,
  updateManagedUser,
} from "../services/user.service.js"
import { asyncHandler } from "../utils/api-error.js"

export const getUsers = asyncHandler(async (req, res) => {
  const result = await listUsersForAdmin({
    search: req.query.search,
    role: req.query.role,
    status: req.query.status,
    page: req.query.page,
    limit: req.query.limit,
  })

  res.status(200).json({
    users: result.users,
    pagination: result.pagination,
  })
})

export const updateUser = asyncHandler(async (req, res) => {
  const user = await updateManagedUser(req.user, req.params.id, req.body)
  res.status(200).json({ user })
})
