/** "Guns N' Roses" → "guns-n-roses". Empty for names with no a-z or 0-9. */
export function slugifyArtist(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

/**
 * Pick the artist names that belong on /artist/<slug>: the artist, plus credits
 * that include them as whole words ("Drake & 21 Savage" on /artist/drake).
 * Exact matches come first.
 */
export function matchArtists(names, slug) {
  const target = slugifyArtist(slug)
  if (!target) return []
  const isExact = name => slugifyArtist(name) === target
  return names
    .filter(name => `-${slugifyArtist(name)}-`.includes(`-${target}-`))
    .sort((a, b) => isExact(b) - isExact(a))
}
