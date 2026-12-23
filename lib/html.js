/**
 * JSON.stringify for use inside a <script> block. Escaping "<" stops values
 * like "</script>" from closing the block; the parsed JSON is unchanged.
 */
export function jsonForScript(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c')
}
