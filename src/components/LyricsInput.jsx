import { useRef, useState } from 'react'

export default function LyricsInput({ onSearch, onRandomArtist, isSearching, isLoadingRandom, busy }) {
  const [query, setQuery] = useState('')
  const [hint, setHint] = useState('')
  const input = useRef(null)

  const handleSubmit = (e) => {
    e.preventDefault()
    if (query.trim()) {
      setHint('')
      onSearch(query)
    } else input.current.focus()
  }

  const handleSurprise = () => {
    if (query.trim()) {
      setHint('')
      onRandomArtist(query.trim())
    } else {
      setHint('Type an artist first, and we’ll pick one of their songs.')
      input.current.focus()
    }
  }

  return (
    <>
      <form onSubmit={handleSubmit} data-veil role="search">
        <label htmlFor="q">
          Song or artist
          <input
            id="q"
            ref={input}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Try “Dreams”"
            autoComplete="off"
            enterKeyHint="search"
          />
        </label>
        <button type="submit" className="ink" disabled={busy}>
          {isSearching ? 'Finding songs…' : 'Find songs'}
        </button>
      </form>
      <button type="button" className="plain" onClick={handleSurprise} disabled={busy} data-veil>
        {isLoadingRandom ? 'Choosing a song…' : 'Or surprise me with any song by this artist'}
      </button>
      {hint && <p className="said" role="status">{hint}</p>}
    </>
  )
}
