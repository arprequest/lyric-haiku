import { syllable } from 'syllable'

// Words common in lyrics that the syllable library miscounts
const FIXES = {
  poem: 2, poems: 2, poet: 2, poets: 2, cruel: 2, evening: 2, evenings: 2,
  goodbye: 2, goodbyes: 2, loneliness: 3, "it'll": 2, "that'll": 2,
  everything: 3, "everything's": 3, everyone: 3, "everyone's": 3,
  everybody: 4, "everybody's": 4, everyday: 3, everywhere: 3,
}

function countWord(word) {
  if (Object.hasOwn(FIXES, word)) return FIXES[word]
  // It also stumbles when -ing follows a vowel: going is go + ing, seeing is see + ing
  const stem = word.match(/^(.*[aeiouy])ing$/) || word.match(/^(.*(?:y|ee)|be|(?:un|out|over)?(?:go|do))in'$/)
  return stem ? syllable(stem[1]) + 1 : syllable(word)
}

/**
 * Count syllables in a line of text
 * @param {string} line - The text to count syllables in
 * @returns {number} - Number of syllables
 */
export function countSyllables(line) {
  if (!line || typeof line !== 'string') return 0

  // Clean the line - remove punctuation but keep words
  const cleaned = line
    .trim()
    .toLowerCase()
    .replace(/[^\w\s']/g, '')
    .replace(/\s+/g, ' ')

  if (!cleaned) return 0

  return cleaned.split(' ').reduce((total, word) => total + countWord(word), 0)
}

/**
 * Check if a line has exactly n syllables
 * @param {string} line - The text to check
 * @param {number} n - Target syllable count
 * @returns {boolean}
 */
export function hasSyllables(line, n) {
  return countSyllables(line) === n
}
