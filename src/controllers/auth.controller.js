import { env } from "../config/env.js"
import { registerUser, signInUser } from "../services/auth.service.js"
import { asyncHandler } from "../utils/api-error.js"
import { serializeUser } from "../utils/serializers.js"
import {
  getTokenMaxAgeMs,
  signAuthToken,
} from "../utils/token.js"

function authCookieOptions(maxAge) {
  const options = {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: "/",
  }

  if (typeof maxAge === "number") {
    options.maxAge = maxAge
  }

  return options
}

function setAuthCookie(res, token, rememberMe) {
  res.cookie(
    env.cookieName,
    token,
    authCookieOptions(getTokenMaxAgeMs(rememberMe))
  )
}

export const signUp = asyncHandler(async (req, res) => {
  const user = await registerUser(req.body)
  const token = signAuthToken(user.id, false)
  setAuthCookie(res, token, false)

  res.status(200).json({ user })
})

export const signIn = asyncHandler(async (req, res) => {
  const { user, rememberMe } = await signInUser(req.body)
  const token = signAuthToken(user.id, rememberMe)
  setAuthCookie(res, token, rememberMe)

  res.status(200).json({ user })
})

export const getCurrentUser = asyncHandler(async (req, res) => {
  const user = serializeUser(req.userDoc)
  res.status(200).json({ user })
})

export const signOut = asyncHandler(async (req, res) => {
  res.clearCookie(env.cookieName, authCookieOptions())
  res.status(200).json({ success: true })
})
