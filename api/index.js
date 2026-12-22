import { app } from "../src/app.js"
import { connectToMongoDB } from "../src/config/db.js"

/**
 * Vercel serverless entry point. The Express app and the MongoDB client are
 * module-scoped, so warm invocations reuse the same connection pool.
 */
export default async function handler(req, res) {
  try {
    await connectToMongoDB()
  } catch (error) {
    console.error(
      "MongoDB connection failed:",
      error instanceof Error ? error.message : error
    )

    res.statusCode = 503
    res.setHeader("Content-Type", "application/json")
    res.end(
      JSON.stringify({
        error: "The database is unavailable. Please try again later.",
        code: "DATABASE_UNAVAILABLE",
      })
    )
    return
  }

  return app(req, res)
}
