import { usePainting } from './Painting'

const DROPS = [30, 62, 40, 74, 28, 54, 44, 66]

export default function HaikuStrips({ history }) {
  const shown = history.slice(0, 8)
  const [rail] = usePainting(({ paintBranch }, element) => paintBranch(element), [shown.length])

  if (shown.length === 0) return null

  return (
    <section className="fresh">
      <h2 className="gutter">Fresh from the branch</h2>
      <div className="bough" tabIndex={0} role="region" aria-label="Recent haiku">
        <div className="rail" ref={rail}>
          <div className="row gutter">
            {shown.map((item, i) => (
              <a key={item.id} className="strip" data-hang href={`/haiku/${item.id}`} style={{ '--drop': `${DROPS[i]}px` }}>
                <span className="poem">
                  {item.haiku.map((line, n) => <i key={n}>{line}</i>)}
                  {item.song && <small>{item.song.title}<br />{item.song.artist}</small>}
                </span>
              </a>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
