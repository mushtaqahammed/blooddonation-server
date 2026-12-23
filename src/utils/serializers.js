const USER_ROLES = ["admin", "donor", "volunteer"]
const USER_STATUSES = ["active", "blocked"]

/** Safely serialize timestamps from both current and legacy MongoDB records. */
function toIsoString(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? new Date(0).toISOString()
      : value.toISOString()
  }

  const date = value ? new Date(value) : null

  return date && !Number.isNaN(date.getTime())
    ? date.toISOString()
    : new Date(0).toISOString()
}

export function isUserRole(value) {
  return typeof value === "string" && USER_ROLES.includes(value)
}

export function isUserStatus(value) {
  return typeof value === "string" && USER_STATUSES.includes(value)
}

/** Existing users created before the status field existed are active. */
export function normalizeUserStatus(value) {
  return value === "blocked" ? "blocked" : "active"
}

export function serializeUser(doc) {
  return {
    id: doc._id.toString(),
    name: doc.name?.trim() || doc.email.split("@")[0],
    email: doc.email,
    image: doc.image ?? null,
    role: isUserRole(doc.role) ? doc.role : "unknown",
    status: normalizeUserStatus(doc.status),
    bloodGroup: doc.bloodGroup ?? "",
    district: doc.district ?? "",
    upazila: doc.upazila ?? "",
    createdAt: doc.createdAt?.toISOString() ?? new Date(0).toISOString(),
  }
}

/**
 * Minimal public donor card data. Never includes email, IDs, account metadata
 * or private contact details. The avatar URL is the only profile media exposed.
 * Active status is the existing availability signal.
 */
export function serializePublicDonor(doc) {
  return {
    name: doc.name?.trim() || "LifeDrop Donor",
    image: doc.image ?? null,
    bloodGroup: doc.bloodGroup,
    district: doc.district,
    upazila: doc.upazila,
    isAvailable: normalizeUserStatus(doc.status) === "active",
  }
}

export function serializeDonation(doc) {
  const donationDate = doc.donationDate ?? doc.neededDate ?? ""
  const message = doc.message ?? doc.notes ?? ""

  return {
    id: doc._id.toString(),
    donorId: doc.donorId,
    donorName: doc.donorName,
    donorEmail: doc.donorEmail,
    confirmedDonorId: doc.confirmedDonorId,
    confirmedDonorName: doc.confirmedDonorName,
    confirmedDonorEmail: doc.confirmedDonorEmail,
    recipientName: doc.recipientName,
    bloodGroup: doc.bloodGroup,
    district: doc.district,
    upazila: doc.upazila,
    hospitalName: doc.hospitalName,
    address: doc.address ?? doc.fullAddress ?? "",
    donationDate,
    donationTime: doc.donationTime ?? "",
    message,
    contactNumber: doc.contactNumber ?? "",
    urgency: doc.urgency ?? "normal",
    // Kept for backwards compatibility with older records and clients.
    neededDate: donationDate,
    notes: message,
    status: doc.status ?? "pending",
    createdAt: toIsoString(doc.createdAt),
    updatedAt: toIsoString(doc.updatedAt),
  }
}

/** Public representation that omits donor contact details and internal IDs. */
export function serializePublicDonation(doc) {
  const donationDate = doc.donationDate ?? doc.neededDate ?? ""
  const message = doc.message ?? doc.notes ?? ""

  return {
    id: doc._id.toString(),
    donorName: doc.donorName,
    recipientName: doc.recipientName,
    bloodGroup: doc.bloodGroup,
    district: doc.district,
    upazila: doc.upazila,
    hospitalName: doc.hospitalName,
    address: doc.address ?? doc.fullAddress ?? "",
    donationDate,
    donationTime: doc.donationTime ?? "",
    message,
    urgency: doc.urgency ?? "normal",
    status: doc.status ?? "pending",
    createdAt: toIsoString(doc.createdAt),
    updatedAt: toIsoString(doc.updatedAt),
  }
}

export function serializeFunding(doc) {
  return {
    id: doc._id.toString(),
    title: doc.title,
    amount: doc.amount,
    receivedDate: doc.receivedDate,
    note: doc.note ?? "",
    createdByName: doc.createdByName ?? "",
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  }
}

export function serializePaymentOption(option) {
  return {
    id: option.id,
    name: option.name,
    description: option.description,
    purpose: option.purpose,
    amount: option.amount,
    currency: option.currency,
  }
}

export function serializePayment(doc) {
  return {
    id: doc._id.toString(),
    kind: doc.kind ?? "payment",
    optionId: doc.optionId,
    optionName: doc.optionName,
    description: doc.description ?? "",
    purpose: doc.purpose,
    paymentType: doc.paymentType ?? "one-time",
    amount: doc.amount,
    currency: doc.currency,
    status: doc.status,
    stripeSessionId: doc.stripeSessionId ?? null,
    stripePaymentIntentId: doc.stripePaymentIntentId ?? null,
    checkoutExpiresAt: doc.checkoutExpiresAt
      ? doc.checkoutExpiresAt.toISOString()
      : null,
    paidAt: doc.paidAt ? doc.paidAt.toISOString() : null,
    expiredAt: doc.expiredAt ? doc.expiredAt.toISOString() : null,
    failedAt: doc.failedAt ? doc.failedAt.toISOString() : null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  }
}

/**
 * Minimal public funding transaction row. Deliberately omits user IDs, email,
 * Stripe session/payment intent identifiers, and other internal details.
 */
export function serializeFundingTransaction(doc) {
  const fundingDate =
    doc.paidAt ?? doc.updatedAt ?? doc.createdAt ?? new Date()
  const date =
    fundingDate instanceof Date ? fundingDate : new Date(fundingDate)
  const rawName = typeof doc.userName === "string" ? doc.userName.trim() : ""
  const isEmailLike = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawName)

  return {
    id: doc._id.toString(),
    donorName:
      rawName && !isEmailLike ? rawName : "LifeDrop Supporter",
    amount: doc.amount,
    currency: doc.currency,
    fundingDate: Number.isNaN(date.getTime())
      ? new Date().toISOString()
      : date.toISOString(),
  }
}
