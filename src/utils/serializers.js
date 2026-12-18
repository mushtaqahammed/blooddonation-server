export const USER_ROLES = ["admin", "donor", "volunteer"]
export const USER_STATUSES = ["active", "blocked"]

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

export function serializeDonation(doc) {
  return {
    id: doc._id.toString(),
    donorId: doc.donorId,
    donorName: doc.donorName,
    donorEmail: doc.donorEmail,
    recipientName: doc.recipientName,
    bloodGroup: doc.bloodGroup,
    district: doc.district,
    upazila: doc.upazila,
    hospitalName: doc.hospitalName,
    contactNumber: doc.contactNumber,
    neededDate: doc.neededDate,
    urgency: doc.urgency,
    notes: doc.notes ?? "",
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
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
