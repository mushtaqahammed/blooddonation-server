import { MongoClient } from "mongodb"
import dotenv from "dotenv"

dotenv.config({ path: "C:/Assignment/Assignment-10/blooddonation-server/.env" })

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
const uri = `mongodb://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${hosts}/?${opts}`

const client = new MongoClient(uri)
await client.connect()
const db = client.db(process.env.MONGODB_DB || "blood-donation")

const users = await db
  .collection("user")
  .find({}, { projection: { email: 1, role: 1, status: 1, name: 1, bloodGroup: 1, district: 1, upazila: 1, image: 1, createdAt: 1 } })
  .toArray()
console.log("USERS:")
for (const u of users) {
  console.log(
    ` - ${u.role?.padEnd(9)} ${String(u.status ?? "active").padEnd(8)} ${u.email} bg=${u.bloodGroup ?? "-"} d=${u.district ?? "-"} u=${u.upazila ?? "-"} img=${u.image ? "yes" : "no"}`
  )
}
const accs = await db.collection("account").find({}, { projection: { userId: 1, providerId: 1 } }).toArray()
console.log("\nACCOUNT userIds:", accs.map((a) => `${a.providerId}:${a.userId}`).join(", "))

const reqs = await db.collection("donationRequests").find({}).toArray()
console.log("\nDONATION REQUESTS:")
for (const r of reqs) {
  console.log(
    ` - ${r._id} status=${r.status} bg=${r.bloodGroup} donor=${r.donorEmail} recipient=${r.recipientName} confirmed=${r.confirmedDonorEmail ?? "-"} createdAt=${r.createdAt}`
  )
}

const pays = await db.collection("payments").find({}).toArray()
console.log("\nPAYMENTS:")
for (const p of pays) {
  console.log(
    ` - ${p._id} kind=${p.kind ?? "-"} option=${p.optionId} status=${p.status} amount=${p.amount} ${p.currency} session=${p.stripeSessionId ?? "-"} user=${p.userEmail ?? p.userId}`
  )
}
await client.close()
