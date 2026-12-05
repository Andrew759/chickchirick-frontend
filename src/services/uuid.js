/**
 * UUID v4 helper with fallback for non-secure contexts
 * (HTTP on LAN IP, older browsers) where crypto.randomUUID is missing.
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

/**
 * @returns {string} RFC 4122 version 4 UUID
 */
export function randomUUID() {
  // Secure context + modern browsers
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }

  // crypto.getRandomValues is more widely available (still needs secure context in some browsers)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16)
    crypto.getRandomValues(bytes)
    bytes[6] = (bytes[6] & 0x0f) | 0x40 // version 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80 // variant 10
    return bytesToUuid(bytes)
  }

  // Last-resort Math.random fallback (not cryptographically strong, but keeps the app usable)
  const bytes = new Uint8Array(16)
  for (let i = 0; i < 16; i++) bytes[i] = (Math.random() * 256) | 0
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  return bytesToUuid(bytes)
}

/**
 * Install global polyfill: crypto.randomUUID when missing.
 * Safe to call multiple times.
 */
export function polyfillRandomUUID() {
  if (typeof crypto === 'undefined') return
  if (typeof crypto.randomUUID === 'function') return

  try {
    // Some environments expose a non-writable crypto; fail quietly.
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
