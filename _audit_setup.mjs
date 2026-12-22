import { MongoClient, ObjectId } from "mongodb"
import dotenv from "dotenv"
import { hashPassword } from "./src/utils/password.js"

dotenv.config({ path: "C:/Assignment/Assignment-10/blooddonation-server/.env" })

function buildUri() {
  const user = process.env.DB_USER?.trim()
  const pass = process.env.DB_PASS
  const hosts = (process.env.MONGODB_HOSTS || "")
    .split(",")
    .map((h) => h.trim())
    .filter(Boolean)
    .join(",")
  const rs = process.env.MONGODB_REPLICA_SET?.trim()
  const opts = new URLSearchParams({ ssl: "true", authSource: "admin" })
  if (rs) opts.set("replicaSet", rs)
  return `mongodb://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${hosts}/?${opts}`
}

export const AUDIT_PASSWORD = "AuditTest123!"

const TEST_USERS = [
  {
    email: "audit-admin@lifedrop.test",
    name: "Audit Admin",
    role: "admin",
    bloodGroup: "A+",
    district: "54",
    upazila: "408",
  },
  {
    email: "audit-donor@lifedrop.test",
    name: "Audit Donor",
    role: "donor",
    bloodGroup: "O+",
    district: "16",
    upazila: "144",
  },
  {
    email: "audit-volunteer@lifedrop.test",
    name: "Audit Volunteer",
    role: "volunteer",
    bloodGroup: "B+",
    district: "17",
    upazila: "153",
  },
]

export async function connect() {
  const client = new MongoClient(buildUri())
  await client.connect()
  return client
}

export async function seedUsers(db) {
  const users = db.collection("user")
  const accounts = db.collection("account")
  const passwordHash = await hashPassword(AUDIT_PASSWORD)
  const created = {}

  for (const spec of TEST_USERS) {
    await users.deleteOne({ email: spec.email })
    await accounts.deleteMany({ userEmail: spec.email })

    const _id = new ObjectId()
    const now = new Date()
    await users.insertOne({
      _id,
      name: spec.name,
      email: spec.email,
      emailVerified: false,
      image: null,
      role: spec.role,
      status: "active",
      bloodGroup: spec.bloodGroup,
      district: spec.district,
      upazila: spec.upazila,
      createdAt: now,
      updatedAt: now,
    })
    await accounts.insertOne({
      _id: new ObjectId(),
      accountId: _id.toString(),
      providerId: "credential",
      userId: _id,
      userEmail: spec.email,
      password: passwordHash,
      createdAt: now,
      updatedAt: now,
    })
    created[spec.role] = { id: _id.toString(), email: spec.email }
  }

  return created
}

export async function cleanup(db) {
  const users = db.collection("user")
  const pattern = /@lifedrop\.test$/i
  const all = await users
    .find({}, { projection: { _id: 1, email: 1 } })
    .toArray()
  const matched = all.filter((d) => pattern.test(d.email ?? ""))
  const emails = matched.map((d) => d.email)
  const ids = matched.map((d) => d._id)

  if (emails.length === 0) return

  await db.collection("account").deleteMany({
    $or: [{ userEmail: { $in: emails } }, { userId: { $in: ids } }],
  })
  await users.deleteMany({ email: { $in: emails } })
  await db
    .collection("donationRequests")
    .deleteMany({ donorEmail: { $in: emails } })
  await db.collection("payments").deleteMany({ userEmail: { $in: emails } })
}

if (process.argv[1] && process.argv[1].includes("_audit_setup")) {
  const client = await connect()
  const db = client.db(process.env.MONGODB_DB || "blood-donation")
  if (process.argv[2] === "cleanup") {
    await cleanup(db)
    console.log("audit test data cleaned up")
  } else {
    const created = await seedUsers(db)
    console.log("seeded:", JSON.stringify(created))
  }
  await client.close()
}
