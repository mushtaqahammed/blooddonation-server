import "dotenv/config"

function buildMongoUri() {
  if (process.env.MONGODB_URI) {
    return process.env.MONGODB_URI
  }

  const user = process.env.DB_USER?.trim()
  const pass = process.env.DB_PASS
  const hosts = (process.env.MONGODB_HOSTS || "")
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean)
    .join(",")

  if (!user || !pass || !hosts) {
    throw new Error(
      "MongoDB configuration is missing. Set MONGODB_URI or DB_USER, DB_PASS and MONGODB_HOSTS."
    )
  }

  const replicaSet = process.env.MONGODB_REPLICA_SET?.trim()
  const credentials = `${encodeURIComponent(user)}:${encodeURIComponent(pass)}`
  const options = new URLSearchParams({
    ssl: "true",
    authSource: "admin",
  })

  if (replicaSet) {
    options.set("replicaSet", replicaSet)
  }

  return `mongodb://${credentials}@${hosts}/?${options.toString()}`
}

if (!process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET environment variable is not set")
}

const corsOrigins = (process.env.CORS_ORIGIN || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean)

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT) || 5000,
  mongoUri: buildMongoUri(),
  dbName: process.env.MONGODB_DB || "blood-donation",
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "1d",
  rememberMeExpiresIn: process.env.REMEMBER_ME_EXPIRES_IN || "30d",
  jwtIssuer: process.env.JWT_ISSUER || "lifedrop-api",
  jwtAudience: process.env.JWT_AUDIENCE || "lifedrop-client",
  cookieName: process.env.COOKIE_NAME || "lifedrop_token",
  cookieSecure: process.env.COOKIE_SECURE === "true",
  cookieSameSite: process.env.COOKIE_SAME_SITE || "lax",
  corsOrigins,
  clientUrl: (
    process.env.CLIENT_URL?.trim() ||
    corsOrigins[0] ||
    "http://localhost:3000"
  ).replace(/\/+$/, ""),
  stripeSecretKey: process.env.STRIPE_SECRET_KEY?.trim() || "",
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET?.trim() || "",
  imgbbApiKey: process.env.IMGBB_API_KEY || "",
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || "",
  geminiModel: process.env.GEMINI_AI_MODEL?.trim() || "gemini-helium",
}


