import { env } from "../config/env.js"
import { registerUser, signInUser } from "../services/auth.service.js"
import { asyncHandler } from "../utils/api-error.js"
import { serializeUser } from "../utils/serializers.js"
import {
  getTokenMaxAgeMs,
  signAuthToken,
} from "../utils/token.js"

function authCookieOptions(maxAge, req) {
  const isHttps =
    req?.secure || req?.headers?.["x-forwarded-proto"] === "https"

  const options = {
    httpOnly: true,
    secure: env.cookieSecure || isHttps,
    sameSite: env.cookieSameSite,
    path: "/",
  }

  if (typeof maxAge === "number") {
    options.maxAge = maxAge
  }

  return options
}

function issueSession(res, user, rememberMe, req) {
  const token = signAuthToken(user.id, rememberMe)
  res.cookie(
    env.cookieName,
    token,
    authCookieOptions(getTokenMaxAgeMs(rememberMe), req)
  )
}

export const signUp = asyncHandler(async (req, res) => {
  const user = await registerUser(req.body)
  issueSession(res, user, false, req)

  res.status(200).json({ user })
})

export const signIn = asyncHandler(async (req, res) => {
  const { user, rememberMe } = await signInUser(req.body)
  issueSession(res, user, rememberMe, req)

  res.status(200).json({ user })
})

export const getCurrentUser = asyncHandler(async (req, res) => {
  const user = serializeUser(req.userDoc)
  res.status(200).json({ user })
})

export const signOut = asyncHandler(async (req, res) => {
  res.clearCookie(env.cookieName, authCookieOptions(undefined, req))
  res.status(200).json({ success: true })
})
