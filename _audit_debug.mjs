const BASE = "http://localhost:5000"

const res = await fetch(`${BASE}/api/auth/sign-in`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    email: "audit-donor@lifedrop.test",
    password: "AuditTest123!",
    role: "donor",
  }),
})
console.log("status", res.status)
console.log("set-cookie header:", JSON.stringify(res.headers.get("set-cookie")))
console.log("all headers:", [...res.headers.entries()].map(([k, v]) => `${k}=${v.slice(0, 60)}`).join(" | "))

const raw = res.headers.get("set-cookie")
const token = raw?.match(/^[^=]+=([^;]+)/)?.[1]
console.log("token extracted:", token ? `${token.slice(0, 25)}... (${token.length})` : "NONE")

const cookieTest = await fetch(`${BASE}/api/auth/me`, {
  headers: { Cookie: `lifedrop_token=${token}` },
})
console.log("with Cookie header:", cookieTest.status, JSON.stringify(await cookieTest.json()))

const bearerTest = await fetch(`${BASE}/api/auth/me`, {
  headers: { Authorization: `Bearer ${token}` },
})
console.log("with Authorization header:", bearerTest.status, JSON.stringify(await bearerTest.json()))
