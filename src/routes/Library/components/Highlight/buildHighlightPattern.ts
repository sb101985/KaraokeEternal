const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Build a single case-insensitive regex with a capturing group that matches any
 * of the query tokens. Returns null when the query is empty so callers can
 * short-circuit rendering.
 */
const buildHighlightPattern = (filterStr: string): RegExp | null => {
  // search ignores punctuation, so "dont" finds "Don’t": let the highlight skip it too
  const tokens = filterStr.trim().split(/\s+/).map(t => t.replace(/[\p{P}\p{S}]/gu, '')).filter(Boolean)
  if (tokens.length === 0) return null
  return new RegExp(`(${tokens.map(t => [...t].map(escapeRegExp).join('[’\'.\\-]?')).join('|')})`, 'gi')
}

export default buildHighlightPattern
