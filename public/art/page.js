// Brings the server-rendered haiku and artist pages to life.
import { paintBranch, paintTree } from './painting.js'

for (const stage of document.querySelectorAll('[data-seed]')) {
  const painting = paintTree(stage, { seed: stage.dataset.seed, counts: stage.dataset.counts.split(',').map(Number), foot: 462 })
  const again = stage.querySelector('[data-again]')
  if (again) {
    again.hidden = matchMedia('(prefers-reduced-motion: reduce)').matches
    again.onclick = () => { scrollTo({ top: 0 }); painting.replay() }
  }
}
for (const rail of document.querySelectorAll('[data-branch]')) paintBranch(rail)

const copy = document.querySelector('[data-copy]')
if (copy && navigator.clipboard) {
  copy.hidden = false
  copy.onclick = async () => {
    const said = document.querySelector('[role=status]')
    try {
      await navigator.clipboard.writeText(copy.dataset.copy)
      said.textContent = 'Haiku copied'
    } catch {
      said.textContent = 'Copying is blocked here. Select the lines to copy them.'
    }
  }
}
