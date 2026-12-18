import jwt from "jsonwebtoken"

import { env } from "../config/env.js"

const DURATION_UNITS_MS = {
  ms: 1,
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
}

export function parseDurationToMs(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value
  }

  if (typeof value !== "string") {
    return null
  }

  const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h|d)$/i)

  if (!match) {
    return null
  }

  const amount = Number(match[1])
  const unit = match[2].toLowerCase()
  return Math.round(amount * DURATION_UNITS_MS[unit])
}

export function getTokenExpiry(rememberMe) {
  return rememberMe ? env.rememberMeExpiresIn : env.jwtExpiresIn
}

export function getTokenMaxAgeMs(rememberMe) {
  const expiry = getTokenExpiry(rememberMe)
  return parseDurationToMs(expiry) ?? 24 * 60 * 60 * 1000
}

export function signAuthToken(userId, rememberMe = false) {
  return jwt.sign({ sub: userId.toString() }, env.jwtSecret, {
    algorithm: "HS256",
    expiresIn: getTokenExpiry(rememberMe),
    issuer: env.jwtIssuer,
    audience: env.jwtAudience,
  })
}

export function verifyAuthToken(token) {
  return jwt.verify(token, env.jwtSecret, {
    algorithms: ["HS256"],
    issuer: env.jwtIssuer,
    audience: env.jwtAudience,
  })
}
