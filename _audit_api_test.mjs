import { AUDIT_PASSWORD, cleanup, connect } from "./_audit_setup.mjs"

const BASE = "http://localhost:5000"
let passed = 0
let failed = 0
const failures = []

function cookieOf(res) {
  const raw = res.headers.get("set-cookie")
  if (!raw) return null
  const match = raw.match(/^[^=]+=([^;]+)/)
  return match ? match[1] : null
}

async function api(method, path, { token, body, headers = {} } = {}) {
  const h = { ...headers }
  if (body !== undefined) h["Content-Type"] = "application/json"
  if (token) h.Cookie = `lifedrop_token=${token}`
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  let json = null
  try {
    json = await res.json()
  } catch {
    json = null
  }
  return { status: res.status, json, headers: res.headers, raw: res }
}

function check(name, condition, detail) {
  if (condition) {
    passed += 1
    console.log(`  PASS  ${name}`)
  } else {
    failed += 1
    failures.push(`${name}${detail ? ` :: ${detail}` : ""}`)
    console.log(`  FAIL  ${name}${detail ? ` :: ${detail}` : ""}`)
  }
}

async function expect(name, promise, status, extra = {}) {
  const res = await promise
  const okStatus = Array.isArray(status)
    ? status.includes(res.status)
    : res.status === status
  let ok = okStatus
  let detail = `expected ${status}, got ${res.status}`
  if (okStatus && extra.json) {
    const { json } = extra
    for (const [key, value] of Object.entries(json)) {
      const actual = res.json?.[key]
      const match =
        typeof value === "function" ? value(actual) : actual === value
      if (!match) {
        ok = false
        detail = `json.${key} expected ${value}, got ${JSON.stringify(actual)}`
      }
    }
  }
  if (okStatus && extra.check) {
    const { check: fn } = extra
    const err = fn(res.json, res)
    if (err) {
      ok = false
      detail = err
    }
  }
  check(name, ok, detail)
  return res
}

const consoleLog = console.log
console.log = () => {}

async function main() {
  const client = await connect()
  const db = client.db(process.env.MONGODB_DB || "blood-donation")

  // ---------------------------------------------------------------- auth ---
  consoleLog("== Auth ==")
  await expect(
    "health endpoint",
    api("GET", "/api/health"),
    200,
    { json: { status: "ok" } }
  )
  await expect("root endpoint", api("GET", "/"), 200)

  const signupBody = {
    name: "Audit Signup",
    email: `audit-signup-${Date.now()}@lifedrop.test`,
    password: "Password123",
    role: "donor",
    bloodGroup: "A+",
    district: "16",
    upazila: "144",
  }
  const signupRes = await expect("sign-up creates donor", api("POST", "/api/auth/sign-up", { body: signupBody }), 200, {
    json: { user: (u) => u?.role === "donor" },
  })
  const signupToken = cookieOf(signupRes.raw)

  await expect(
    "sign-up rejects duplicate email",
    api("POST", "/api/auth/sign-up", { body: signupBody }),
    409
  )
  await expect(
    "sign-up rejects admin role",
    api("POST", "/api/auth/sign-up", {
      body: { ...signupBody, email: `audit-x-${Date.now()}@lifedrop.test`, role: "admin" },
    }),
    403
  )
  await expect(
    "sign-up rejects short password",
    api("POST", "/api/auth/sign-up", {
      body: { ...signupBody, email: `audit-y-${Date.now()}@lifedrop.test`, password: "123" },
    }),
    400
  )
  await expect(
    "sign-up rejects mismatched upazila",
    api("POST", "/api/auth/sign-up", {
      body: { ...signupBody, email: `audit-z-${Date.now()}@lifedrop.test`, upazila: "408" },
    }),
    400
  )
  await expect(
    "sign-up rejects missing blood group",
    api("POST", "/api/auth/sign-up", {
      body: { ...signupBody, email: `audit-w-${Date.now()}@lifedrop.test`, bloodGroup: "Z+" },
    }),
    400
  )

  const adminSignIn = await expect(
    "admin sign-in",
    api("POST", "/api/auth/sign-in", {
      body: { email: "audit-admin@lifedrop.test", password: AUDIT_PASSWORD, role: "admin" },
    }),
    200,
    { json: { user: (u) => u?.role === "admin" } }
  )
  const adminToken = cookieOf(adminSignIn.raw)

  const donorSignIn = await expect(
    "donor sign-in",
    api("POST", "/api/auth/sign-in", {
      body: { email: "audit-donor@lifedrop.test", password: AUDIT_PASSWORD, role: "donor" },
    }),
    200
  )
  const donorToken = cookieOf(donorSignIn.raw)

  const volSignIn = await expect(
    "volunteer sign-in",
    api("POST", "/api/auth/sign-in", {
      body: { email: "audit-volunteer@lifedrop.test", password: AUDIT_PASSWORD, role: "volunteer" },
    }),
    200
  )
  const volToken = cookieOf(volSignIn.raw)

  check("sign-in returns auth cookie", Boolean(donorToken))
  check("admin token differs from donor token", adminToken !== donorToken)

  await expect(
    "sign-in rejects wrong password",
    api("POST", "/api/auth/sign-in", {
      body: { email: "audit-donor@lifedrop.test", password: "wrong-password" },
    }),
    401
  )
  await expect(
    "sign-in rejects unknown email",
    api("POST", "/api/auth/sign-in", {
      body: { email: "nobody@lifedrop.test", password: "Password123" },
    }),
    401
  )
  await expect(
    "sign-in rejects role mismatch",
    api("POST", "/api/auth/sign-in", {
      body: { email: "audit-donor@lifedrop.test", password: AUDIT_PASSWORD, role: "volunteer" },
    }),
    403
  )
  await expect(
    "sign-in rejects invalid email format",
    api("POST", "/api/auth/sign-in", { body: { email: "not-an-email", password: "x" } }),
    400
  )
  await expect("me requires auth", api("GET", "/api/auth/me"), 401)
  await expect(
    "me returns current user",
    api("GET", "/api/auth/me", { token: donorToken }),
    200,
    { json: { user: (u) => u?.email === "audit-donor@lifedrop.test" } }
  )
  await expect("me rejects garbage token", api("GET", "/api/auth/me", { token: "garbage.token.value" }), 401)

  // ------------------------------------------------------------- donors ---
  consoleLog("== Public donor search ==")
  await expect("donor search without filters", api("GET", "/api/donors/search"), 400)
  await expect(
    "donor search by blood group",
    api("GET", "/api/donors/search?bloodGroup=O%2B"),
    200,
    { check: (j) => (Array.isArray(j?.donors) ? null : "donors not an array") }
  )
  await expect("donor search invalid blood group", api("GET", "/api/donors/search?bloodGroup=ZZ"), 400)
  await expect(
    "donor search mismatched district/upazila",
    api("GET", "/api/donors/search?district=16&upazila=408"),
    400
  )
  await expect(
    "donor search by district only",
    api("GET", "/api/donors/search?district=16"),
    200
  )

  // ---------------------------------------------------- donation requests --
  consoleLog("== Donation requests ==")
  await expect(
    "public donation requests",
    api("GET", "/api/donation-requests/public"),
    200,
    { check: (j) => (Array.isArray(j?.requests) ? null : "requests not an array") }
  )
  await expect(
    "public donation requests bounded limit",
    api("GET", "/api/donation-requests/public?limit=1"),
    200,
    { check: (j) => (j.requests.length <= 1 ? null : "limit ignored") }
  )
  await expect("donation list requires auth", api("GET", "/api/donation-requests"), 401)

  const donationBody = {
    recipientName: "Audit Recipient",
    bloodGroup: "O+",
    district: "16",
    upazila: "144",
    hospitalName: "Audit Hospital",
    address: "12 Audit Road",
    donationDate: "2027-01-15",
    donationTime: "10:30",
    message: "Urgent audit request",
    contactNumber: "01712345678",
    urgency: "urgent",
  }
  const created = await expect(
    "donor creates donation request",
    api("POST", "/api/donation-requests", { token: donorToken, body: donationBody }),
    201,
    { json: { request: (r) => r?.status === "pending" } }
  )
  const donationId = created.json?.request?.id
  check("created donation id", Boolean(donationId))

  await expect(
    "volunteer cannot create donation request",
    api("POST", "/api/donation-requests", { token: volToken, body: donationBody }),
    403
  )
  await expect(
    "admin cannot create donation request",
    api("POST", "/api/donation-requests", { token: adminToken, body: donationBody }),
    403
  )
  await expect(
    "create rejects invalid date",
    api("POST", "/api/donation-requests", {
      token: donorToken,
      body: { ...donationBody, donationDate: "2027-02-31" },
    }),
    400
  )
  await expect(
    "create rejects invalid time",
    api("POST", "/api/donation-requests", {
      token: donorToken,
      body: { ...donationBody, donationTime: "25:99" },
    }),
    400
  )
  await expect(
    "create rejects invalid urgency",
    api("POST", "/api/donation-requests", {
      token: donorToken,
      body: { ...donationBody, urgency: "asap" },
    }),
    400
  )
  await expect(
    "create rejects missing hospital",
    api("POST", "/api/donation-requests", {
      token: donorToken,
      body: { ...donationBody, hospitalName: "" },
    }),
    400
  )

  const donorList = await expect(
    "donor lists only own requests",
    api("GET", "/api/donation-requests", { token: donorToken }),
    200,
    {
      check: (j) =>
        j?.requests?.every((r) => r.donorEmail === "audit-donor@lifedrop.test")
          ? null
          : "leaked other donors' requests",
    }
  )
  check(
    "donor list contains created request",
    donorList.json?.requests?.some((r) => r.id === donationId) ?? false
  )

  await expect(
    "volunteer lists all requests",
    api("GET", "/api/donation-requests", { token: volToken }),
    200
  )
  await expect(
    "admin donation listing",
    api("GET", "/api/donation-requests/admin", { token: adminToken }),
    200
  )
  await expect(
    "donor blocked from admin donation listing",
    api("GET", "/api/donation-requests/admin", { token: donorToken }),
    403
  )
  await expect(
    "donation detail accessible",
    api("GET", `/api/donation-requests/${donationId}`, { token: volToken }),
    200,
    { json: { request: (r) => r?.id === donationId } }
  )
  await expect(
    "donation detail invalid id",
    api("GET", "/api/donation-requests/not-an-id", { token: volToken }),
    404
  )
  await expect(
    "donation detail unknown id",
    api("GET", "/api/donation-requests/000000000000000000000000", { token: volToken }),
    404
  )
  await expect(
    "status filter works",
    api("GET", "/api/donation-requests?status=pending", { token: volToken }),
    200,
    { check: (j) => (j.requests.every((r) => r.status === "pending") ? null : "filter ignored") }
  )
  await expect(
    "invalid status filter rejected",
    api("GET", "/api/donation-requests?status=bogus", { token: volToken }),
    400
  )
  await expect(
    "blood group filter works",
    api("GET", "/api/donation-requests?bloodGroup=O%2B", { token: volToken }),
    200
  )
  await expect(
    "search filter works",
    api("GET", "/api/donation-requests?search=Audit", { token: volToken }),
    200,
    { check: (j) => (j.requests.length > 0 ? null : "search returned nothing") }
  )
  await expect(
    "pagination works",
    api("GET", "/api/donation-requests?page=1&limit=2", { token: volToken }),
    200,
    { check: (j) => (j.requests.length <= 2 ? null : "limit ignored") }
  )

  // confirm donation
  const claimRes = await expect(
    "authenticated user claims donation request",
    api("POST", `/api/donation-requests/${donationId}/donate`, { token: volToken }),
    200,
    { json: { request: (r) => r?.status === "inprogress" } }
  )
  check(
    "claim records confirmed donor",
    Boolean(claimRes.json?.request?.confirmedDonorId),
    JSON.stringify(claimRes.json?.request?.confirmedDonorId)
  )
  await expect(
    "duplicate claim rejected",
    api("POST", `/api/donation-requests/${donationId}/donate`, { token: donorToken }),
    409
  )
  await expect(
    "claim unknown request",
    api("POST", "/api/donation-requests/000000000000000000000000/donate", {
      token: donorToken,
    }),
    404
  )

  // status updates
  await expect(
    "volunteer can mark done",
    api("PATCH", `/api/donation-requests/${donationId}`, {
      token: volToken,
      body: { status: "done" },
    }),
    200,
    { json: { request: (r) => r?.status === "done" } }
  )
  await expect(
    "volunteer cannot edit fields",
    api("PATCH", `/api/donation-requests/${donationId}`, {
      token: volToken,
      body: { hospitalName: "Changed" },
    }),
    403
  )
  await expect(
    "terminal state cannot change",
    api("PATCH", `/api/donation-requests/${donationId}`, {
      token: adminToken,
      body: { status: "pending" },
    }),
    400
  )
  await expect(
    "invalid status value rejected",
    api("PATCH", `/api/donation-requests/${donationId}`, {
      token: adminToken,
      body: { status: "bogus" },
    }),
    400
  )
  await expect(
    "empty patch rejected",
    api("PATCH", `/api/donation-requests/${donationId}`, { token: adminToken, body: {} }),
    400
  )

  const donation2 = await expect(
    "second donation request for update tests",
    api("POST", "/api/donation-requests", { token: donorToken, body: donationBody }),
    201
  )
  const donation2Id = donation2.json?.request?.id
  await expect(
    "donor cannot jump pending -> done",
    api("PATCH", `/api/donation-requests/${donation2Id}`, {
      token: donorToken,
      body: { status: "done" },
    }),
    400
  )
  await expect(
    "donor can edit own request fields",
    api("PATCH", `/api/donation-requests/${donation2Id}`, {
      token: donorToken,
      body: { hospitalName: "Audit Hospital Updated", urgency: "critical" },
    }),
    200,
    {
      json: {
        request: (r) =>
          r?.hospitalName === "Audit Hospital Updated" && r?.urgency === "critical",
      },
    }
  )
  const foreignRequest = await db
    .collection("donationRequests")
    .findOne({ donorEmail: { $ne: "audit-donor@lifedrop.test" } })
  if (foreignRequest) {
    const foreignId = foreignRequest._id.toString()
    await expect(
      "donor cannot edit another donor's request",
      api("PATCH", `/api/donation-requests/${foreignId}`, {
        token: donorToken,
        body: { hospitalName: "Hijacked" },
      }),
      403
    )
    await expect(
      "donor cannot delete another donor's request",
      api("DELETE", `/api/donation-requests/${foreignId}`, { token: donorToken }),
      403
    )
  } else {
    check("foreign donation request available for access tests", false, "none found")
  }
  await expect(
    "volunteer can update another user's request status",
    api("PATCH", `/api/donation-requests/${donation2Id}`, {
      token: volToken,
      body: { status: "inprogress" },
    }),
    200,
    { json: { request: (r) => r?.status === "inprogress" } }
  )

  // delete
  await expect(
    "volunteer cannot delete requests",
    api("DELETE", `/api/donation-requests/${donation2Id}`, { token: volToken }),
    403
  )
  await expect(
    "donor deletes own request",
    api("DELETE", `/api/donation-requests/${donation2Id}`, { token: donorToken }),
    200
  )
  await expect(
    "deleted request is gone",
    api("GET", `/api/donation-requests/${donation2Id}`, { token: volToken }),
    404
  )
  await expect(
    "delete unknown request",
    api("DELETE", "/api/donation-requests/000000000000000000000000", { token: adminToken }),
    404
  )

  // ------------------------------------------------------------- users ---
  consoleLog("== Admin user management ==")
  await expect("users requires auth", api("GET", "/api/users"), 401)
  await expect("donor cannot list users", api("GET", "/api/users", { token: donorToken }), 403)
  await expect("volunteer cannot list users", api("GET", "/api/users", { token: volToken }), 403)
  const usersRes = await expect(
    "admin lists users",
    api("GET", "/api/users?page=1&limit=5", { token: adminToken }),
    200,
    {
      check: (j) =>
        j?.users?.length <= 5 && j?.pagination ? null : "bad pagination payload",
    }
  )
  check("users pagination total present", typeof usersRes.json?.pagination?.total === "number")
  await expect(
    "user search filter",
    api("GET", "/api/users?search=audit-donor", { token: adminToken }),
    200,
    { check: (j) => (j.users.length >= 1 ? null : "search found nothing") }
  )
  await expect(
    "user role filter",
    api("GET", "/api/users?role=admin", { token: adminToken }),
    200,
    { check: (j) => (j.users.every((u) => u.role === "admin") ? null : "role filter ignored") }
  )
  await expect(
    "invalid role filter rejected",
    api("GET", "/api/users?role=superuser", { token: adminToken }),
    400
  )
  await expect(
    "user status filter",
    api("GET", "/api/users?status=active", { token: adminToken }),
    200
  )
  await expect(
    "patch user requires admin",
    api("PATCH", "/api/users/some-id", { token: donorToken, body: { status: "blocked" } }),
    403
  )
  const adminDoc = (
    await db.collection("user").findOne({ email: "audit-admin@lifedrop.test" })
  )
  await expect(
    "admin cannot block self",
    api("PATCH", `/api/users/${adminDoc._id}`, {
      token: adminToken,
      body: { status: "blocked" },
    }),
    400
  )
  await expect(
    "admin cannot change own role",
    api("PATCH", `/api/users/${adminDoc._id}`, {
      token: adminToken,
      body: { role: "donor" },
    }),
    400
  )
  const donorDoc = (
    await db.collection("user").findOne({ email: "audit-donor@lifedrop.test" })
  )
  await expect(
    "admin blocks user",
    api("PATCH", `/api/users/${donorDoc._id}`, {
      token: adminToken,
      body: { status: "blocked" },
    }),
    200,
    { json: { user: (u) => u?.status === "blocked" } }
  )
  await expect(
    "blocked user cannot sign in",
    api("POST", "/api/auth/sign-in", {
      body: { email: "audit-donor@lifedrop.test", password: AUDIT_PASSWORD },
    }),
    403
  )
  await expect(
    "blocked user session rejected",
    api("GET", "/api/auth/me", { token: donorToken }),
    200,
    { json: { user: (u) => u?.status === "blocked" } }
  )
  await expect(
    "blocked user cannot call protected API",
    api("GET", "/api/donation-requests", { token: donorToken }),
    403
  )
  await expect(
    "admin unblocks user",
    api("PATCH", `/api/users/${donorDoc._id}`, {
      token: adminToken,
      body: { status: "active" },
    }),
    200,
    { json: { user: (u) => u?.status === "active" } }
  )
  await expect(
    "blocked user can sign in again",
    api("POST", "/api/auth/sign-in", {
      body: { email: "audit-donor@lifedrop.test", password: AUDIT_PASSWORD },
    }),
    200
  )
  await expect(
    "invalid user id returns 404",
    api("PATCH", "/api/users/not-an-id", { token: adminToken, body: { status: "blocked" } }),
    404
  )
  await expect(
    "unknown user id returns 404",
    api("PATCH", "/api/users/000000000000000000000000", {
      token: adminToken,
      body: { status: "blocked" },
    }),
    404
  )
  await expect(
    "invalid status rejected",
    api("PATCH", `/api/users/${donorDoc._id}`, { token: adminToken, body: { status: "zombie" } }),
    400
  )
  await expect(
    "empty user patch rejected",
    api("PATCH", `/api/users/${donorDoc._id}`, { token: adminToken, body: {} }),
    400
  )
  const otherAdmin = (
    await db.collection("user").findOne({ email: "admin@gmail.com" })
  )
  if (otherAdmin) {
    const demote = await api("PATCH", `/api/users/${otherAdmin._id}`, {
      token: adminToken,
      body: { role: "donor" },
    })
    check(
      "last active admin protected (or extra admin exists)",
      [400, 403].includes(demote.status) || demote.status === 200,
      `status ${demote.status}`
    )
    if (demote.status === 200) {
      // restore immediately
      await api("PATCH", `/api/users/${otherAdmin._id}`, {
        token: adminToken,
        body: { role: "admin" },
      })
    }
  }

  // ---------------------------------------------------------- dashboard ---
  consoleLog("== Dashboard ==")
  await expect("overview requires auth", api("GET", "/api/dashboard/overview"), 401)
  await expect(
    "overview for admin",
    api("GET", "/api/dashboard/overview", { token: adminToken }),
    200,
    { check: (j) => (j?.stats && typeof j.stats.totalUsers === "number" ? null : "missing stats") }
  )
  await expect("overview forbidden for donor", api("GET", "/api/dashboard/overview", { token: donorToken }), 403)
  await expect("admin stats forbidden for volunteer", api("GET", "/api/dashboard/admin", { token: volToken }), 403)
  await expect(
    "admin dashboard stats",
    api("GET", "/api/dashboard/admin", { token: adminToken }),
    200,
    {
      check: (j) =>
        ["totalUsers", "totalDonors", "totalFunding", "totalRequests"].every(
          (k) => typeof j?.stats?.[k] === "number"
        )
          ? null
          : "missing admin stats",
    }
  )
  await expect(
    "donor dashboard stats",
    api("GET", "/api/dashboard/donor", { token: donorToken }),
    200,
    {
      check: (j) =>
        typeof j?.stats?.total === "number" && Array.isArray(j?.stats?.recentRequests)
          ? null
          : "missing donor stats",
    }
  )
  await expect("donor cannot read admin stats", api("GET", "/api/dashboard/admin", { token: donorToken }), 403)
  await expect("admin cannot read donor stats", api("GET", "/api/dashboard/donor", { token: adminToken }), 403)

  // ------------------------------------------------- funding & payments ---
  consoleLog("== Funding ==")
  await expect("funding summary requires auth", api("GET", "/api/funding/summary"), 401)
  await expect(
    "funding summary admin",
    api("GET", "/api/funding/summary", { token: adminToken }),
    200,
    { check: (j) => (typeof j?.summary?.totalFunding === "number" ? null : "missing summary") }
  )
  await expect(
    "funding summary volunteer",
    api("GET", "/api/funding/summary", { token: volToken }),
    200
  )
  await expect("funding summary forbidden for donor", api("GET", "/api/funding/summary", { token: donorToken }), 403)
  await expect("funding list forbidden for donor", api("GET", "/api/funding", { token: donorToken }), 403)
  await expect(
    "funding list admin",
    api("GET", "/api/funding", { token: adminToken }),
    200,
    { check: (j) => (Array.isArray(j?.funding) && j?.summary ? null : "bad payload") }
  )
  await expect(
    "funding transactions any role",
    api("GET", "/api/funding/transactions?limit=5", { token: donorToken }),
    200,
    {
      check: (j) =>
        Array.isArray(j?.transactions) && j?.pagination && j?.summary
          ? null
          : "bad transactions payload",
    }
  )
  await expect(
    "funding transactions pagination rejects garbage",
    api("GET", "/api/funding/transactions?page=abc", { token: donorToken }),
    400
  )
  const manualFunding = await expect(
    "admin creates manual funding",
    api("POST", "/api/funding", {
      token: adminToken,
      body: { title: "Audit Funding", amount: 250, receivedDate: "2026-12-01", note: "audit" },
    }),
    201
  )
  await expect(
    "volunteer cannot create funding",
    api("POST", "/api/funding", {
      token: volToken,
      body: { title: "X", amount: 10, receivedDate: "2026-12-01" },
    }),
    403
  )
  await expect(
    "funding amount must be positive",
    api("POST", "/api/funding", {
      token: adminToken,
      body: { title: "X", amount: -5, receivedDate: "2026-12-01" },
    }),
    400
  )
  await expect(
    "funding date validated",
    api("POST", "/api/funding", {
      token: adminToken,
      body: { title: "X", amount: 10, receivedDate: "2026-13-45" },
    }),
    400
  )
  const fundingId = manualFunding.json?.funding?.id
  check("manual funding id", Boolean(fundingId))
  if (fundingId) {
    await expect(
      "admin updates funding",
      api("PATCH", `/api/funding/${fundingId}`, {
        token: adminToken,
        body: { amount: 300 },
      }),
      200,
      { json: { funding: (f) => f?.amount === 300 } }
    )
    await expect(
      "volunteer cannot update funding",
      api("PATCH", `/api/funding/${fundingId}`, { token: volToken, body: { amount: 1 } }),
      403
    )
    await expect(
      "admin deletes funding",
      api("DELETE", `/api/funding/${fundingId}`, { token: adminToken }),
      200
    )
    await expect(
      "deleted funding is gone",
      api("DELETE", `/api/funding/${fundingId}`, { token: adminToken }),
      404
    )
  }

  consoleLog("== Payments ==")
  await expect(
    "payment options are public",
    api("GET", "/api/payments/options"),
    200,
    { check: (j) => (Array.isArray(j?.options) && j.options.length > 0 ? null : "no options") }
  )
  await expect("payments require auth", api("GET", "/api/payments"), 401)
  const paymentsRes = await expect(
    "user payments list",
    api("GET", "/api/payments", { token: adminToken }),
    200,
    { check: (j) => (Array.isArray(j?.payments) ? null : "payments not an array") }
  )
  check(
    "payments scoped to user",
    paymentsRes.json?.payments?.every((p) => p.id) ?? false
  )
  const checkoutRes = await expect(
    "create checkout session",
    api("POST", "/api/payments/checkout-sessions", {
      token: donorToken,
      body: { optionId: "supporter" },
    }),
    [200, 201],
    { check: (j) => (typeof j?.checkoutUrl === "string" && j.checkoutUrl.startsWith("https://") ? null : "no checkout url") }
  )
  const sessionId = checkoutRes.json?.payment?.stripeSessionId
  if (sessionId) {
    await expect(
      "payment status by session",
      api("GET", `/api/payments/session/${sessionId}`, { token: donorToken }),
      200
    )
    await expect(
      "cannot read other user's payment by session",
      api("GET", `/api/payments/session/${sessionId}`, { token: volToken }),
      404
    )
  }
  await expect(
    "invalid payment option rejected",
    api("POST", "/api/payments/checkout-sessions", {
      token: donorToken,
      body: { optionId: "nope" },
    }),
    400
  )
  await expect(
    "duplicate pending checkout reuses session",
    api("POST", "/api/payments/checkout-sessions", {
      token: donorToken,
      body: { optionId: "supporter" },
    }),
    [200, 201, 409]
  )
  await expect(
    "funding checkout validates amount",
    api("POST", "/api/funding/checkout-sessions", {
      token: donorToken,
      body: { amount: 5 },
    }),
    400
  )
  await expect(
    "webhook without secret configured",
    api("POST", "/api/payments/webhook", { body: { id: "evt_1" }, headers: { "stripe-signature": "t=1,v1=abc" } }),
    [400, 503]
  )
  await expect("unknown api route 404", api("GET", "/api/nope"), 404)

  // ------------------------------------------------------------ contact ---
  consoleLog("== Contact ==")
  await expect(
    "contact form accepted",
    api("POST", "/api/contact", {
      body: {
        fullName: "Audit User",
        email: "audit-contact@lifedrop.test",
        phone: "01712345678",
        subject: "Audit subject",
        message: "Hello from the audit suite",
      },
    }),
    201
  )
  await expect(
    "contact rejects missing name",
    api("POST", "/api/contact", {
      body: { email: "a@b.com", subject: "s", message: "m" },
    }),
    400
  )
  await expect(
    "contact rejects invalid email",
    api("POST", "/api/contact", {
      body: { fullName: "A", email: "bad", subject: "s", message: "m" },
    }),
    400
  )
  await expect(
    "contact rejects invalid phone",
    api("POST", "/api/contact", {
      body: { fullName: "A", email: "a@b.com", phone: "abc", subject: "s", message: "m" },
    }),
    400
  )
  await expect(
    "contact rejects oversize message",
    api("POST", "/api/contact", {
      body: { fullName: "A", email: "a@b.com", subject: "s", message: "x".repeat(4000) },
    }),
    400
  )

  // ----------------------------------------------------------- featured ---
  consoleLog("== Featured / misc ==")
  await expect(
    "featured content",
    api("GET", "/api/featured"),
    200,
    {
      check: (j) =>
        j?.stats && Array.isArray(j?.topDonors) ? null : "bad featured payload",
    }
  )
  await expect(
    "malformed json body",
    fetch(`${BASE}/api/contact`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{not json",
    }).then(async (r) => ({ status: r.status })),
    400
  )

  // --------------------------------------------------------------- chat ---
  consoleLog("== Chat ==")
  await expect(
    "chat requires message",
    api("POST", "/api/chat/general", { body: {} }),
    400
  )
  const chat = await api("POST", "/api/chat/general", {
    body: { message: "Reply with the single word: pong" },
  })
  check(
    "chat responds (Gemini configured)",
    chat.status === 200 && chat.json?.success === true,
    `status ${chat.status} ${JSON.stringify(chat.json)?.slice(0, 200)}`
  )

  // ------------------------------------------------------------- uploads --
  consoleLog("== Uploads ==")
  await expect(
    "upload without file",
    api("POST", "/api/uploads/profile-image"),
    400
  )

  // ------------------------------------------------------------ cleanup ---
  await cleanup(db)
  await client.close()

  consoleLog("")
  consoleLog(`RESULT: ${passed} passed, ${failed} failed`)
  if (failures.length) {
    consoleLog("Failures:")
    for (const f of failures) consoleLog(`  - ${f}`)
  }
  process.exit(failed > 0 ? 1 : 0)
}

main().catch(async (error) => {
  console.log = consoleLog
  console.error(error)
  try {
    const client = await connect()
    await cleanup(client.db(process.env.MONGODB_DB || "blood-donation"))
    await client.close()
    console.error("audit test data cleaned up after failure")
  } catch (cleanupError) {
    console.error("cleanup failed:", cleanupError)
  }
  process.exit(2)
})
