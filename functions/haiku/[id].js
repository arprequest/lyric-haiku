// GET /haiku/:id - Server-rendered haiku permalink page

import { slugifyArtist } from '../../lib/artistSlug.js'
import { escHtml } from '../../lib/html.js'
import { htmlPage, notFoundPage } from '../../lib/page.js'
import { songSeed } from '../../public/art/seed.js'
import { countSyllables } from '../../src/utils/syllableCounter.js'

export async function onRequestGet(context) {
  const { env, params } = context
  const id = params.id

  if (!id) {
    return new Response('Not found', { status: 404 })
  }

  try {
    const row = await env.DB.prepare(`
      SELECT id, line1, line2, line3, song_title, song_artist, is_exact
      FROM haikus
      WHERE id = ?
    `).bind(id).first()

    if (!row) {
      return notFoundPage({
        title: 'Haiku not found',
        heading: 'Haiku not found',
        text: 'It may have been removed, or the link might be wrong.',
        action: 'Find a new haiku',
      })
    }

    const haiku = [row.line1, row.line2, row.line3]
    const counts = row.is_exact ? [5, 7, 5] : haiku.map(countSyllables)
    const title = row.song_title
      ? `${row.song_title} by ${row.song_artist} — Lyric Haiku`
      : 'Lyric Haiku'
    const description = haiku.join(' / ')
    const pageUrl = `https://lyric-haiku.com/haiku/${row.id}`
    const artistSlug = row.song_artist
      ? slugifyArtist(row.song_artist)
      : null
    const artist = artistSlug
      ? `<a href="/artist/${escHtml(artistSlug)}">${escHtml(row.song_artist)}</a>`
      : escHtml(row.song_artist)
    const shareText = `${haiku.join('\n')}${row.song_title ? `\n\n- From "${row.song_title}" by ${row.song_artist}` : ''}\n\n${pageUrl}`
    const music = row.song_title && encodeURIComponent(`${row.song_title} ${row.song_artist}`)
    const link = (href, label) => `<a class="plain" href="${escHtml(href)}" target="_blank" rel="noopener noreferrer">${label}</a>`

    const html = htmlPage({
      title,
      description,
      url: pageUrl,
      type: 'article',
      // Share pictures are cached for a year: raise v whenever the design changes
      image: `https://lyric-haiku.com/og/${row.id}?v=2`,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CreativeWork',
        name: title,
        description,
        text: haiku.join('\n'),
        url: pageUrl,
        ...(row.song_title && {
          isBasedOn: {
            '@type': 'MusicRecording',
            name: row.song_title,
            byArtist: { '@type': 'MusicGroup', name: row.song_artist },
          },
        }),
      },
      body: `  <main class="one">
    <section class="stage" data-seed="${escHtml(songSeed(row.song_title, row.song_artist))}" data-counts="${counts.join(',')}">
      <div class="copy gutter">
        <h1 class="lines${haiku.some(line => line.length > 34) ? ' long' : ''}">
          ${haiku.map(line => `<span class="line">${escHtml(line)}</span>`).join('\n          ')}
        </h1>
        <p class="from" data-veil>${row.song_title ? `From <b>${escHtml(row.song_title)}</b> by ${artist}. ` : ''}${row.is_exact ? '' : `This is the closest match, at ${counts.join(',\u00a0')}.`}</p>
        <div class="acts" data-veil>
          <a class="ink" href="/">Find a haiku in your song</a>
          <button class="plain" data-copy="${escHtml(shareText)}" hidden>Copy haiku</button>
          <button class="plain" data-again hidden>Bloom again</button>
        </div>
        <p class="said" role="status"></p>
      </div>
    </section>
    <section class="share gutter">
      <h2>Send it to someone</h2>
      <div class="acts">
        ${link(`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`, 'Post on X')}
        ${link(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(pageUrl)}`, 'Share on Facebook')}
        ${music ? `${link(`https://open.spotify.com/search/${music}`, 'Listen on Spotify')}
        ${link(`https://music.apple.com/search?term=${music}`, 'Listen on Apple Music')}` : ''}
      </div>
    </section>
  </main>`,
    })

    const response = new Response(html, {
      status: 200,
      headers: { 'Content-Type': 'text/html;charset=UTF-8' }
    })

    context.waitUntil(
      env.DB.prepare('INSERT INTO events (type, data, created_at) VALUES (?, ?, ?)')
        .bind('permalink_view', JSON.stringify({ id: row.id, song_title: row.song_title, song_artist: row.song_artist }), Date.now())
        .run()
        .catch(() => {})
    )

    return response
  } catch (error) {
    console.error('Error rendering haiku page:', error)
    return new Response('Server error', { status: 500 })
  }
}
