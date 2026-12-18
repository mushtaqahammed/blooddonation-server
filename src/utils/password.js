import { randomBytes, scrypt, timingSafeEqual } from "node:crypto"

// Kept identical to Better Auth's Node password hashing so accounts created
// before the backend migration can still sign in.
const SCRYPT_CONFIG = {
  N: 16384,
  r: 16,
  p: 1,
  dkLen: 64,
}

function generateKey(password, salt) {
  return new Promise((resolve, reject) => {
    scrypt(
      password.normalize("NFKC"),
      salt,
      SCRYPT_CONFIG.dkLen,
      {
        N: SCRYPT_CONFIG.N,
        r: SCRYPT_CONFIG.r,
        p: SCRYPT_CONFIG.p,
        maxmem: 128 * SCRYPT_CONFIG.N * SCRYPT_CONFIG.r * 2,
      },
      (error, key) => {
        if (error) {
          reject(error)
        } else {
          resolve(key)
        }
      }
    )
  })
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex")
  const key = await generateKey(password, salt)
  return `${salt}:${key.toString("hex")}`
}

export async function verifyPassword(hash, password) {
  if (typeof hash !== "string") {
    return false
  }

  const [salt, expectedKey] = hash.split(":")

  if (!salt || !expectedKey) {
    return false
  }

  try {
    const derivedKey = await generateKey(password, salt)
    const actual = Buffer.from(derivedKey.toString("hex"))
    const expected = Buffer.from(expectedKey)

    if (actual.byteLength !== expected.byteLength) {
      return false
    }

    return timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}
