import { MongoClient } from "mongodb"

import { env } from "./env.js"

const client = new MongoClient(env.mongoUri)
let database = null
let isConnected = false

export async function connectToMongoDB() {
  if (isConnected && database) {
    return client
  }

  await client.connect()
  database = client.db(env.dbName)
  isConnected = true
  console.log("You successfully connected to MongoDB!")
  return client
}

function getDatabase() {
  if (!database) {
    throw new Error("MongoDB is not connected. Call connectToMongoDB() first.")
  }

  return database
}

export function collections() {
  const db = getDatabase()

  return {
    users: db.collection("user"),
    accounts: db.collection("account"),
    donationRequests: db.collection("donationRequests"),
    funding: db.collection("funding"),
    contactMessages: db.collection("contactMessages"),
    payments: db.collection("payments"),
    stripeWebhookEvents: db.collection("stripeWebhookEvents"),
  }
}

export async function closeMongoDB() {
  if (isConnected) {
    await client.close()
    isConnected = false
    database = null
  }
}
