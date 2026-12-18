import { app } from "./src/app.js"
import { connectToMongoDB } from "./src/config/db.js"
import { env } from "./src/config/env.js"

export { connectToMongoDB }

async function start() {
  await connectToMongoDB()

  app.listen(env.port, () => {
    console.log(`Blood donation API listening on port ${env.port}`)
  })
}

start().catch((error) => {
  console.error("Failed to start the server:", error)
  process.exit(1)
})
