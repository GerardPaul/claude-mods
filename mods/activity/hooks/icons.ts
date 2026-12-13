import { rects } from './sprites'

// Pixel icons for the quest board, in the sprites' palette. The 7x7 badges match the ones on the sprites.
const ICON_ROWS = {
  quest: [
    '.kkkkkkkkkk.', 'khhhhhhhhhhk', '.kkkkkkkkkk.', '..kmmmmmmk..', '..kmkkkkmk..', '..kmmmmmmk..',
    '..kmkkkmmk..', '..kmmmmmmk..', '..kmmmmrrk..', '.kkkkkkrrkk.', 'khhhhhhhhhhk', '.kkkkkkkkkk.',
  ],
  ok: ['ggggggg', 'ggggggg', 'gggggWg', 'ggggWgg', 'gWgWggg', 'ggWgggg', 'ggggggg'],
  fail: ['rrrrrrr', 'rWrrrWr', 'rrWrWrr', 'rrrWrrr', 'rrWrWrr', 'rWrrrWr', 'rrrrrrr'],
  deny: ['ooooooo', 'oooWooo', 'oooWooo', 'oooWooo', 'ooooooo', 'oooWooo', 'ooooooo'],
  run: ['uuuuuuu', 'uuuuuuu', 'uuuuuuu', 'uWuWuWu', 'uuuuuuu', 'uuuuuuu', 'uuuuuuu'],
  next: ['uuuuuuu', 'uuWuuuu', 'uuWWuuu', 'uuWWWuu', 'uuWWuuu', 'uuWuuuu', 'uuuuuuu'],
  todo: ['nnnnnnn', 'nmmmmmn', 'nmmmmmn', 'nmmmmmn', 'nmmmmmn', 'nmmmmmn', 'nnnnnnn'],
  time: ['nnnnnnnn', '.m....m.', '..myym..', '...yy...', '...yy...', '..m..m..', '.myyyym.', 'nnnnnnnn'],
  actions: ['....oo..', '...oo...', '..oo....', '.ooooo..', '...oo...', '..oo....', '.oo.....', 'o.......'],
  party: ['.xxxxxx.', 'xuuuuuux', 'xuuyyuux', 'xuyyyyux', 'xuuyyuux', '.xuuuux.', '..xuux..', '...xx...'],
  potion: ['...nn...', '...mm...', '..mmmm..', '.mrrrrm.', '.rrrrrr.', '.rrWrrr.', '.rrrrrr.', '..rrrr..'],
  pin: ['..rrrr..', '.rrrrrr.', '.rWrrrr.', '.rrrrrr.', '..rrrr..', '...nn...', '...nn...', '...n....'],
} as const

export type IconName = keyof typeof ICON_ROWS

export const ICONS = Object.fromEntries(
  Object.entries(ICON_ROWS).map(([name, rows]) => {
    const size = rows.length
    return [
      name,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size * 2}" height="${size * 2}" shape-rendering="crispEdges">${rects([...rows])}</svg>`,
    ]
  }),
) as Record<IconName, string>

// The terminal draws no pictures: one character per icon.
export const ICON_GLYPHS: Record<IconName, string> = {
  quest: '§', ok: '✔', fail: '✘', deny: '!', run: '…', next: '▸', todo: '□',
  time: '⧗', actions: '⚡', party: '⛨', potion: '♥', pin: '•',
}

// Board colours, fixed so the board reads the same on light and dark themes.
export const BOARD = {
  wood: '#4a2f1b',
  paper: '#ecdcb0',
  ledger: '#dfca97',
  ink: '#3b2a1a',
  faded: '#7a5c3e',
  title: '#8b2e1a',
  gold: '#f4c430',
  chip: '#8a5a32',
  chipEdge: '#3d2410',
  chipText: '#f4e6c3',
  empty: '#c9b27c',
}

export const TONE = { normal: '#3f8f4f', warning: '#d9822b', error: '#b23a2e' }

// A wooden sign with the board's name, nailed at the corners.
export const SIGN =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 40" width="240" height="40" shape-rendering="crispEdges">' +
  '<rect x="0" y="2" width="240" height="36" fill="#7a4a26"/>' +
  '<rect x="0" y="14" width="240" height="1" fill="#5e3819"/><rect x="0" y="26" width="240" height="1" fill="#5e3819"/>' +
  '<rect x="0" y="2" width="240" height="2" fill="#94603a"/><rect x="0" y="36" width="240" height="2" fill="#3d2410"/>' +
  '<rect x="6" y="7" width="3" height="3" fill="#9aa5b1"/><rect x="231" y="7" width="3" height="3" fill="#9aa5b1"/>' +
  '<rect x="6" y="30" width="3" height="3" fill="#9aa5b1"/><rect x="231" y="30" width="3" height="3" fill="#9aa5b1"/>' +
  '<text x="120" y="28" text-anchor="middle" font-family="Georgia, \'Times New Roman\', serif" font-size="20" font-weight="bold" ' +
  'letter-spacing="2" fill="#f4c430" stroke="#3d2410" stroke-width="0.8">QUEST BOARD</text>' +
  '</svg>'

// A share in 0..100; anything not a finite number counts as 0.
export const clampPercent = (percent: number) => (Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0)

// A segmented gauge, like a health bar, that fills its slot without stretching: no viewBox, so the
// fill and the notches sit at percentages while the frame and the 2px notch gaps stay crisp.
export function gauge(percent: number, hex: string, segments = 20) {
  const p = clampPercent(percent)
  let notches = ''
  for (let i = 1; i < segments; i++) notches += `<rect x="${(i * 100) / segments}%" y="0" width="2" height="10" fill="${BOARD.chipEdge}"/>`
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="10" shape-rendering="crispEdges">' +
    `<rect width="100%" height="10" fill="${BOARD.empty}"/>` +
    `<rect width="${p}%" height="10" fill="${hex}"/>` +
    notches +
    `<rect width="100%" height="2" fill="${BOARD.chipEdge}"/><rect y="8" width="100%" height="2" fill="${BOARD.chipEdge}"/>` +
    `<rect width="2" height="10" fill="${BOARD.chipEdge}"/><rect x="100%" width="2" height="10" transform="translate(-2 0)" fill="${BOARD.chipEdge}"/>` +
    '</svg>'
  )
}
