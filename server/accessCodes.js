export function sanitizeAccessCode(value) {
  return String(value || '')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 12)
}

export function codesMatch(input, expected) {
  const a = sanitizeAccessCode(input)
  const b = sanitizeAccessCode(expected)
  if (!a || !b || b.length < 4) return false
  return a === b
}
