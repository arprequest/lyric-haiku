// The frame shared by the server-rendered haiku and artist pages. Their look
// comes from public/site.css, and the painting from public/art/page.js.

import { escHtml, jsonForScript } from './html.js'

export function htmlPage({ title, description, url, type = 'website', image, jsonLd, body }) {
  const picture = image || 'https://lyric-haiku.com/art/home-card.jpg'
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escHtml(title)}</title>
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
  <meta name="theme-color" content="#fbf9f3" />
${url ? `  <meta name="description" content="${escHtml(description)}" />
  <link rel="canonical" href="${escHtml(url)}" />

  <!-- Open Graph -->
  <meta property="og:type" content="${type}" />
  <meta property="og:url" content="${escHtml(url)}" />
  <meta property="og:title" content="${escHtml(title)}" />
  <meta property="og:description" content="${escHtml(description)}" />
  <meta property="og:site_name" content="Lyric Haiku" />
  <meta property="og:image" content="${escHtml(picture)}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />

  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escHtml(title)}" />
  <meta name="twitter:description" content="${escHtml(description)}" />
  <meta name="twitter:image" content="${escHtml(picture)}" />

  <!-- JSON-LD -->
  <script type="application/ld+json">
  ${jsonForScript(jsonLd)}
  </script>
` : ''}
  <link rel="preload" href="/fonts/yuji-syuku.woff2" as="font" type="font/woff2" crossorigin />
  <link rel="stylesheet" href="/site.css" />
</head>
<body>
<div class="lh">
  <header class="top gutter"><a class="mark" href="/"><img src="/logo.svg" alt="" width="45" height="52" />Lyric Haiku</a></header>
${body}
</div>
<script type="module" src="/art/page.js"></script>
</body>
</html>`
}

export function notFoundPage({ title, heading, text, action }) {
  return new Response(htmlPage({
    title: `${title} — Lyric Haiku`,
    body: `  <main class="lost gutter">
    <h1>${escHtml(heading)}</h1>
    <p>${escHtml(text)}</p>
    <a class="ink" href="/">${escHtml(action)}</a>
  </main>`,
  }), { status: 404, headers: { 'Content-Type': 'text/html;charset=UTF-8' } })
}
