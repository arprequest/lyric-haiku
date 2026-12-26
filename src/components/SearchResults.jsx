export default function SearchResults({ results, onSelectSong, busy }) {
  if (!results || results.length === 0) return null

  return (
    <ul className="found" aria-label="Songs found">
      {results.map((song) => (
        <li key={song.id}>
          <button type="button" onClick={() => onSelectSong(song)} disabled={busy}>
            {song.thumbnail
              ? <img src={song.thumbnail} alt="" loading="lazy" width="48" height="48" />
              : <span className="blank" />}
            <span>
              <b>{song.title}</b>
              <span>{song.artist}</span>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
