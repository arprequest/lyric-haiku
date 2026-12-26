/**
 * JSON.stringify for use inside a <script> block. Escaping "<" stops values
 * like "</script>" from closing the block; the parsed JSON is unchanged.
 */
export function jsonForScript(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}

export function escHtml(str) {
  if (!str) return ''
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
