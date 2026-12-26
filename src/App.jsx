import { useState, useEffect } from 'react'
import LyricsInput from './components/LyricsInput'
import HaikuDisplay from './components/HaikuDisplay'
import HaikuStrips from './components/HaikuStrips'
import SearchResults from './components/SearchResults'
import { usePainting } from './components/Painting'
import { generateHaiku, generateClosestHaiku } from './utils/haikuGenerator'

// Track event (fire and forget)
const trackEvent = (type, data) => {
  fetch('/api/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type, data })
  }).catch(() => {}) // Ignore errors
}

const RATE_LIMIT_MESSAGE = 'You\'re going a bit fast! Please try again in a few minutes.'

export default function App() {
  const [haikuResult, setHaikuResult] = useState(null)
  const [communityHaikus, setCommunityHaikus] = useState([])
  const [searchResults, setSearchResults] = useState([])
  const [isSearching, setIsSearching] = useState(false)
  const [isLoadingLyrics, setIsLoadingLyrics] = useState(false)
  const [isLoadingRandom, setIsLoadingRandom] = useState(false)
  const [view, setView] = useState('input') // 'input' or 'result'
  const [notice, setNotice] = useState(null) // a problem to tell the visitor about

  // Fetch community haikus on mount
  useEffect(() => {
    const fetchCommunityHaikus = async () => {
      try {
        const response = await fetch('/api/haikus')
        if (response.ok) {
          const data = await response.json()
          setCommunityHaikus(data.haikus || [])
        }
      } catch (error) {
        console.error('Failed to fetch community haikus:', error)
      }
    }
    fetchCommunityHaikus()
  }, [])

  // Save haiku to database and update local state
  const saveHaikuToCommunity = async (result) => {
    if (!result.success) return

    const haikuData = {
      id: result.id || crypto.randomUUID(),
      haiku: result.haiku,
      song: result.song,
      isExact: result.isExact
    }

    // Add to local state immediately
    setCommunityHaikus(prev => [
      { ...haikuData, createdAt: Date.now() },
      ...prev
    ].slice(0, 20))

    // Save to database
    try {
      await fetch('/api/haikus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(haikuData)
      })
    } catch (error) {
      console.error('Failed to save haiku:', error)
    }
  }

  const handleSearch = async (query) => {
    setIsSearching(true)
    setNotice(null)
    setSearchResults([])

    // Track search event
    trackEvent('search', { query })

    try {
      const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`)

      if (response.status === 429) {
        setNotice(RATE_LIMIT_MESSAGE)
        return
      }
      if (!response.ok) throw new Error('Search failed')

      const data = await response.json()
      setSearchResults(data.songs || [])
      if (!data.songs?.length) setNotice('No songs found. Check the spelling, or try the artist’s name.')
    } catch (error) {
      console.error('Search error:', error)
      setNotice('The search didn’t work. Please try again.')
    } finally {
      setIsSearching(false)
    }
  }

  const handleSelectSong = async (song) => {
    setIsLoadingLyrics(true)
    setNotice(`Reading the lyrics to ${song.title}…`)

    try {
      const response = await fetch(`/api/lyrics?url=${encodeURIComponent(song.url)}`)

      if (response.status === 429) {
        setNotice(RATE_LIMIT_MESSAGE)
        return
      }
      if (!response.ok) throw new Error('Failed to fetch lyrics')

      const data = await response.json()

      if (data.error) {
        throw new Error(data.error)
      }

      // Try exact haiku first
      let result = generateHaiku(data.lyrics)

      // If no exact match, use closest match
      if (!result.success) {
        result = generateClosestHaiku(data.lyrics)
      }

      if (!result.success) {
        setNotice('Those lyrics don’t have three lines that fit. Try a different song.')
        return
      }

      const fullResult = { ...result, song, id: crypto.randomUUID() }
      setHaikuResult(fullResult)
      saveHaikuToCommunity(fullResult)
      trackEvent('generate', { song: song.title, artist: song.artist, isExact: result.isExact })
      setView('result')
    } catch (error) {
      console.error('Lyrics error:', error)
      trackEvent('error', { type: 'lyrics_fetch', song: song.title })
      setNotice(<>We couldn’t read those lyrics. Try another song, or <a href={song.url} target="_blank" rel="noopener noreferrer">read them on Genius</a>.</>)
    } finally {
      setIsLoadingLyrics(false)
    }
  }

  const handleRandomArtist = async (artistName) => {
    setIsLoadingRandom(true)
    setSearchResults([])
    setNotice(null)

    try {
      // Search for songs by the artist
      const searchResponse = await fetch(`/api/search?q=${encodeURIComponent(artistName)}`)

      if (searchResponse.status === 429) {
        setNotice(RATE_LIMIT_MESSAGE)
        return
      }
      if (!searchResponse.ok) throw new Error('Search failed')

      const searchData = await searchResponse.json()
      const songs = searchData.songs || []

      // Filter songs that match the artist name (case insensitive)
      const artistSongs = songs.filter(song =>
        song.artist.toLowerCase().includes(artistName.toLowerCase())
      )

      if (artistSongs.length === 0) {
        setNotice(`No songs found by “${artistName}”. Try a different artist.`)
        return
      }

      // Shuffle the songs array for random selection
      const shuffledSongs = [...artistSongs].sort(() => Math.random() - 0.5)

      const maxAttempts = Math.min(10, shuffledSongs.length)
      let lastResult = null
      let lastSong = null
      let rateLimited = false

      // Try up to maxAttempts songs looking for exact 5-7-5
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const randomSong = shuffledSongs[attempt]
        lastSong = randomSong

        try {
          const lyricsResponse = await fetch(`/api/lyrics?url=${encodeURIComponent(randomSong.url)}`)

          if (lyricsResponse.status === 429) {
            rateLimited = true
            break
          }
          if (!lyricsResponse.ok) continue

          const lyricsData = await lyricsResponse.json()

          if (lyricsData.error) continue

          // Try exact haiku
          const result = generateHaiku(lyricsData.lyrics)

          if (result.success && result.isExact) {
            // Found exact 5-7-5 haiku
            const fullResult = { ...result, song: randomSong, id: crypto.randomUUID() }
            setHaikuResult(fullResult)
            saveHaikuToCommunity(fullResult)
            trackEvent('generate', { song: randomSong.title, artist: randomSong.artist, isExact: true, mode: 'random' })
            setView('result')
            return
          }

          // Store closest match as fallback
          if (!lastResult) {
            lastResult = generateClosestHaiku(lyricsData.lyrics)
            if (lastResult.success) {
              lastResult.song = randomSong
            }
          }
        } catch {
          // Continue to next song if this one fails
          continue
        }
      }

      // No exact match found after all attempts, use closest match
      if (lastResult && lastResult.success) {
        lastResult.id = lastResult.id || crypto.randomUUID()
        setHaikuResult(lastResult)
        saveHaikuToCommunity(lastResult)
        trackEvent('generate', { song: lastResult.song.title, artist: lastResult.song.artist, isExact: false, mode: 'random' })
        setView('result')
      } else if (rateLimited) {
        setNotice(RATE_LIMIT_MESSAGE)
      } else {
        setNotice('None of the songs we tried had lines that fit. Try again, or try a different artist.')
      }
    } catch (error) {
      console.error('Random artist error:', error)
      setNotice('We couldn’t find a song. Please try again, or use a different artist.')
    } finally {
      setIsLoadingRandom(false)
    }
  }

  const handleReset = () => {
    setHaikuResult(null)
    setSearchResults([])
    setView('input')
    setNotice(null)
    window.scrollTo(0, 0)
  }

  const busy = isSearching || isLoadingLyrics || isLoadingRandom

  return (
    <div className="lh">
      <header className="top gutter">
        <a className="mark" href="/" onClick={(e) => { e.preventDefault(); handleReset() }}>
          <img src="/logo.svg" alt="" width="45" height="52" />Lyric Haiku
        </a>
      </header>

      {view === 'result' ? (
        <HaikuDisplay result={haikuResult} onReset={handleReset} />
      ) : (
        <main className="home">
          <Hero>
            <h1>There’s a haiku hiding in every song</h1>
            <p className="lead" data-veil>
              Pick a song. We’ll find three lines of five, seven and five syllables, and watch them bloom.
            </p>
            <LyricsInput
              onSearch={handleSearch}
              onRandomArtist={handleRandomArtist}
              isSearching={isSearching}
              isLoadingRandom={isLoadingRandom}
              busy={busy}
            />
            <p className="said" role="status">{notice}</p>
            <SearchResults results={searchResults} onSelectSong={handleSelectSong} busy={busy} />
          </Hero>
          <HaikuStrips history={communityHaikus} />
        </main>
      )}

      <footer className="gutter">
        <p>
          Some songs don’t have lines that land on exactly 5, 7 and 5. When that happens we pick the closest, so not every haiku is perfect, but every word is real.
        </p>
      </footer>
    </div>
  )
}

function Hero({ children }) {
  const [stage] = usePainting(({ paintTree }, element) => paintTree(element, {
    seed: 'home-3', tree: 1, pace: { open: [.8, 1, 1.2], lush: 1.15 },
  }), [])
  return (
    <section className="stage" ref={stage}>
      <div className="copy gutter">{children}</div>
    </section>
  )
}
