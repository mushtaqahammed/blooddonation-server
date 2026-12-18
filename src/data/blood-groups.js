export const BLOOD_GROUPS = [
  "A+",
  "A-",
  "B+",
  "B-",
  "AB+",
  "AB-",
  "O+",
  "O-",
]

export function isBloodGroup(value) {
  return (
    typeof value === "string" &&
    (BLOOD_GROUPS).includes(value)
  )
}
