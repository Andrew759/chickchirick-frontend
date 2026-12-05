/**
 * UUID v4 helper with fallback for non-secure contexts
 * (HTTP on LAN IP, older browsers) where crypto.randomUUID is missing.
 *
 * Native crypto.randomUUID is captured once at module load. After the polyfill
 * assigns itself to crypto.randomUUID, we must NOT call crypto.randomUUID()
 * from inside randomUUID() — that caused "too much recursion".
 */

function bytesToUuid(bytes) {
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return (
    hex.slice(0, 8) +
    '-' +
    hex.slice(8, 12) +
    '-' +
    hex.slice(12, 16) +
    '-' +
    hex.slice(16, 20) +
    '-' +
    hex.slice(20, 32)
  )
}

/** Native implementation captured once at module load (before any polyfill). */
const nativeRandomUUID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID.bind(crypto)
    : null

function uuidFromGetRandomValues() {
  if (typeof crypto === 'undefined' || typeof crypto.getRandomValues !== 'function') {
    return null
  }
  try {
    const bytes = new Uint8Array(16)
    crypto.getRandomValues(bytes)
    bytes[6] = (bytes[6] & 0x0f) | 0x40 // version 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80 // variant 10
    return bytesToUuid(bytes)
  } catch {
    return null
  }
}

function uuidFromMathRandom() {
  const bytes = new Uint8Array(16)
  for (let i = 0; i < 16; i++) bytes[i] = (Math.random() * 256) | 0
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  return bytesToUuid(bytes)
}

/**
 * @returns {string} RFC 4122 version 4 UUID
 */
export function randomUUID() {
  if (nativeRandomUUID) {
    try {
      return nativeRandomUUID()
    } catch {
      // Secure context required in some browsers — fall through
    }
  }

  const fromGrv = uuidFromGetRandomValues()
  if (fromGrv) return fromGrv

  return uuidFromMathRandom()
}

/**
 * Install global polyfill: crypto.randomUUID when missing.
 * Safe to call multiple times. Does not wrap an already-native implementation.
 */
export function polyfillRandomUUID() {
  if (typeof crypto === 'undefined') return
  // Already have a real native implementation — leave it alone
  if (nativeRandomUUID) return
  if (typeof crypto.randomUUID === 'function') return

  try {
    crypto.randomUUID = randomUUID
  } catch {
    try {
      Object.defineProperty(crypto, 'randomUUID', {
        value: randomUUID,
        configurable: true,
        writable: true
      })
    } catch {
      // ignore — callers should use randomUUID() from this module
    }
  }
}
