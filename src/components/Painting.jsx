import { useEffect, useRef } from 'react'

// Served from public/, not bundled, so the first load stays small and the
// haiku pages can share it. Held in a variable so Vite leaves it alone.
const ENGINE = '/art/painting.js'
const engine = () => import(/* @vite-ignore */ ENGINE)

// Runs a painting for as long as the element is on screen. `paint` gets the
// engine and the element, and returns something with stop().
export function usePainting(paint, deps) {
  const element = useRef(null)
  const painting = useRef(null)
  useEffect(() => {
    let gone = false
    engine().then(art => {
      if (!gone && element.current) painting.current = paint(art, element.current)
    }).catch(() => {}) // decoration only: the page works without it
    return () => {
      gone = true
      painting.current?.stop()
      painting.current = null
    }
  }, deps)
  return [element, painting]
}
