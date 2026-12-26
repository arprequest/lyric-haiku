import { useEffect, useRef, useState } from 'react'
import { usePainting } from './Painting'

const isStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

async function copyText(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text)
  // Older browsers
  const el = document.createElement('textarea')
  el.value = text
  el.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0'
  document.body.appendChild(el)
  el.select()
  document.execCommand('copy')
  document.body.removeChild(el)
}

export default function HaikuDisplay({ result, onReset }) {
  const [said, setSaid] = useState('')
  const lines = useRef(null)
  const { song, haiku } = result
  const counts = result.lines.map(line => line.syllables)
  // Same seed as functions/haiku/[id].js, so the permalink shows the same tree
  const seed = `${song?.title || ''}|${song?.artist || ''}`
  const [stage, painting] = usePainting(
    ({ paintTree }, element) => paintTree(element, { seed, counts, foot: 462 }), [result])

  useEffect(() => {
    window.scrollTo(0, 0)
    lines.current.focus({ preventScroll: true })
  }, [result])

  const permalink = `https://lyric-haiku.com${result.id ? `/haiku/${result.id}` : ''}`
  const credit = song ? `\n\n- From "${song.title}" by ${song.artist}` : ''
  const shareText = `${haiku.join('\n')}${credit}\n\n${permalink}`
  const music = song && encodeURIComponent(`${song.title} ${song.artist}`)

  const handleCopy = async () => {
    try {
      await copyText(shareText)
      setSaid('Haiku copied')
    } catch {
      setSaid('Copying is blocked here. Select the lines to copy them.')
    }
  }

  return (
    <main className="one">
      <section className="stage" ref={stage}>
        <div className="copy gutter">
          <div className={`lines${haiku.some(l => l.length > 34) ? ' long' : ''}`} ref={lines} tabIndex={-1} style={{ outline: 0 }}>
            {haiku.map((line, i) => <p key={i}>{line}</p>)}
          </div>
          <p className="from" data-veil>
            {song && <>From <b>{song.title}</b> by {song.artist}. </>}
            {!result.isExact && `This is the closest match, at ${counts.join(',\u00a0')}.`}
          </p>
          <div className="acts" data-veil>
            <button className="ink" onClick={handleCopy}>Copy haiku</button>
            {!isStill() && (
              <button className="plain" onClick={() => { window.scrollTo(0, 0); painting.current?.replay() }}>Bloom again</button>
            )}
            <button className="plain" onClick={onReset}>Try another song</button>
          </div>
          <p className="said" role="status">{said}</p>
        </div>
      </section>
      <section className="share gutter">
        <h2>Send it to someone</h2>
        <div className="acts">
          <a className="plain" target="_blank" rel="noopener noreferrer" href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}`}>Post on X</a>
          <a className="plain" target="_blank" rel="noopener noreferrer" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(permalink)}`}>Share on Facebook</a>
          {song && <>
            <a className="plain" target="_blank" rel="noopener noreferrer" href={`https://open.spotify.com/search/${music}`}>Listen on Spotify</a>
            <a className="plain" target="_blank" rel="noopener noreferrer" href={`https://music.apple.com/search?term=${music}`}>Listen on Apple Music</a>
          </>}
        </div>
      </section>
    </main>
  )
}
