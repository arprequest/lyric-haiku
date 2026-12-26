// GET /artist/:slug - Server-rendered artist page listing all haikus for that artist

import { matchArtists } from '../../lib/artistSlug.js'
import { escHtml } from '../../lib/html.js'
import { htmlPage, notFoundPage } from '../../lib/page.js'

export async function onRequestGet(context) {
  const { env, params } = context
  const slug = params.slug

  if (!slug) {
    return new Response('Not found', { status: 404 })
  }

  try {
    // Slugs drop punctuation, so they can't be turned back into a name.
    // Slugify the stored names and compare those instead.
    const artists = await env.DB.prepare(
      'SELECT DISTINCT song_artist FROM haikus WHERE song_artist IS NOT NULL'
    ).all()
    const names = matchArtists(artists.results.map(row => row.song_artist), slug)

    const result = await env.DB.prepare(`
      SELECT id, line1, line2, line3, song_title, song_artist
      FROM haikus
      WHERE song_artist IN (SELECT value FROM json_each(?))
      ORDER BY created_at DESC
      LIMIT 100
    `).bind(JSON.stringify(names)).all()

    if (!result.results.length) {
      return notFoundPage({
        title: 'Artist not found',
        heading: 'Nothing has bloomed here yet',
        text: 'No one has found a haiku in this artist’s songs yet.',
        action: 'Find the first one',
      })
    }

    // Exact matches sort first, so prefer the artist over a joint credit
    const artistName = names[0]
    const pageUrl = `https://lyric-haiku.com/artist/${slug}`
    const title = `${artistName} Haikus — Lyric Haiku`
    const description = `${result.results.length} haiku${result.results.length !== 1 ? 's' : ''} generated from ${artistName} lyrics. Each poem uses the 5-7-5 syllable pattern.`

    const count = `${result.results.length} haiku from their lyrics`
    const haikusHtml = result.results.map(row => `
      <a class="poem" href="/haiku/${escHtml(row.id)}">
        ${[row.line1, row.line2, row.line3].map(line => `<i>${escHtml(line)}</i>`).join('\n        ')}
        ${row.song_title ? `<small>${escHtml(row.song_title)}</small>` : ''}
      </a>`).join('')

    const html = htmlPage({
      title,
      description,
      url: pageUrl,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        description,
        url: pageUrl,
      },
      body: `  <main class="artist">
    <div class="gutter">
      <h1>${escHtml(artistName)}</h1>
      <p class="lead">${count}</p>
    </div>
    <div class="rail" data-branch></div>
    <div class="grid gutter">${haikusHtml}
    </div>
    <section class="share gutter">
      <h2>There’s a haiku hiding in every song</h2>
      <div class="acts"><a class="ink" href="/">Find a haiku in your song</a></div>
    </section>
  </main>`,
    })

    const response = new Response(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html;charset=UTF-8',
        'Cache-Control': 'public, max-age=3600'
      }
    })

    context.waitUntil(
      env.DB.prepare('INSERT INTO events (type, data, created_at) VALUES (?, ?, ?)')
        .bind('artist_view', JSON.stringify({ slug, artist: artistName, count: result.results.length }), Date.now())
        .run()
        .catch(() => {})
    )

    return response
  } catch (error) {
    console.error('Error rendering artist page:', error)
    return new Response('Server error', { status: 500 })
  }
}
