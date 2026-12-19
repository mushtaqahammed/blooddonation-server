import "dotenv/config"

function buildMongoUri() {
  if (process.env.MONGODB_URI) {
    return process.env.MONGODB_URI
  }

  if (!process.env.DB_USER || !process.env.DB_PASS) {
    throw new Error(
      "MongoDB configuration is missing. Set MONGODB_URI or both DB_USER and DB_PASS."
    )
  }

  return `mongodb://${process.env.DB_USER}:${process.env.DB_PASS}@ac-jxjfbm0-shard-00-00.luq0gtl.mongodb.net:27017,ac-jxjfbm0-shard-00-01.luq0gtl.mongodb.net:27017,ac-jxjfbm0-shard-00-02.luq0gtl.mongodb.net:27017/?ssl=true&replicaSet=atlas-6e5ydt-shard-0&authSource=admin`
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
}
