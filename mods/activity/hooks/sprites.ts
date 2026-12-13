// 16x16 pixel sprites: one shared body, a head and props per class.
export type Role = 'leader' | 'scout' | 'strategist' | 'adventurer' | 'knight'
export type Pose = 'working' | 'idle' | 'done' | 'failed'

const PALETTE: Record<string, string> = {
  k: '#1b1b2f', s: '#f1c27d', y: '#f4c430', r: '#c0392b', h: '#6b4226', w: '#ecf0f1',
  x: '#9aa5b1', e: '#2ecc71', G: '#3f8f4f', D: '#2c6236', p: '#7b4bd1', P: '#4b2a8a',
  u: '#2f5fbf', U: '#1f3f80', m: '#e8d5a3', n: '#5a3d2b', c: '#a93226', t: '#dfe6e9',
  X: '#5c6670', R: '#7f2219', o: '#d9822b', g: '#27ae60', W: '#ffffff',
}

// B body, b body shade, l legs: filled per class.
const BODY = [
  '................',
  '................',
  '................',
  '................',
  '................',
  '................',
  '....skssssks....',
  '....ssssssss....',
  '.....ssssss.....',
  '....BBBBBBBB....',
  '...BBBBBBBBBB...',
  '...sBBbbbbBBs...',
  '....BBBBBBBB....',
  '....bbbbbbbb....',
  '.....ll..ll.....',
  '.....kk..kk.....',
]

type Look = { head: string[]; body: { B: string; b: string; l: string }; props: [number, number, string][] }

const LOOKS: Record<Role, Look> = {
  leader: {
    head: ['................', '....y..y..y.....', '....yyyyyyy.....', '....yeyyyey.....', '....hhhhhhhh....', '....hssssssh....'],
    body: { B: 'p', b: 'P', l: 'P' },
    props: [[10, 2, 'c'], [11, 2, 'c'], [12, 3, 'c'], [13, 3, 'c'], [10, 13, 'c'], [11, 13, 'c'], [12, 12, 'c'], [13, 12, 'c']],
  },
  scout: {
    head: ['................', '......GGGG......', '.....GGGGGG.....', '....GGGGGGGG....', '....GDDDDDDG....', '....GssssssG....'],
    body: { B: 'G', b: 'D', l: 'n' },
    props: [[11, 13, 'y'], [11, 14, 'y'], [10, 15, 'y'], [11, 15, 'k']],
  },
  strategist: {
    head: ['.......p........', '......ppp.......', '.....ppppp......', '...pppppppppp...', '....wwwwwwww....', '....wssssssw....', '....skssssks....', '....swwwwwws....', '.....wwwwww.....'],
    body: { B: 'u', b: 'U', l: 'U' },
    props: [[11, 0, 'm'], [11, 1, 'm'], [11, 2, 'm'], [12, 0, 'm'], [12, 1, 'r'], [12, 2, 'm']],
  },
  adventurer: {
    head: ['................', '................', '.....hhhhhh.....', '....hhhhhhhh....', '....hhhhhhhh....', '....hssssssh....'],
    body: { B: 'r', b: 'R', l: 'n' },
    props: [[5, 13, 't'], [6, 13, 't'], [7, 13, 't'], [8, 13, 't'], [9, 13, 't'], [10, 12, 'y'], [10, 13, 'y'], [10, 14, 'y'], [11, 13, 'n']],
  },
  knight: {
    head: ['................', '......xxxx......', '.....xxxxxx.....', '....xxxxxxxx....', '....xxxxxxxx....', '....xkkkkkkx....', '....xxkxxkxx....', '....xxxxxxxx....', '.....xxxxxx.....'],
    body: { B: 'x', b: 'X', l: 'X' },
    props: [[10, 1, 'y'], [10, 2, 'y'], [10, 3, 'y'], [11, 1, 'y'], [11, 2, 'r'], [11, 3, 'y'], [12, 1, 'y'], [12, 2, 'r'], [12, 3, 'y'], [13, 2, 'y']],
  },
}

export function grid(role: Role) {
  const look = LOOKS[role]
  const rows = BODY.map((row, i) => (look.head[i] ?? row).replace(/[Bbl]/g, ch => look.body[ch as 'B' | 'b' | 'l']).split(''))
  for (const [r, c, ch] of look.props) {
    const row = rows[r]
    if (row) row[c] = ch
  }
  return rows.map(row => row.join(''))
}

// One rect per horizontal run of a color keeps the markup small.
export function rects(rows: string[]) {
  let out = ''
  rows.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const ch = row[x] as string
      let end = x + 1
      while (row[end] === ch) end++
      const fill = PALETTE[ch]
      if (fill) out += `<rect x="${x}" y="${y}" width="${end - x}" height="1" fill="${fill}"/>`
      x = end
    }
  })
  return out
}

const BADGES: Partial<Record<Pose, string>> = {
  done: '<rect x="12" y="12" width="5" height="5" fill="#27ae60"/><rect x="13" y="15" width="1" height="1" fill="#fff"/><rect x="14" y="14" width="1" height="1" fill="#fff"/><rect x="15" y="13" width="1" height="1" fill="#fff"/><rect x="12" y="14" width="1" height="1" fill="#fff"/>',
  failed: '<rect x="12" y="12" width="5" height="5" fill="#c0392b"/><rect x="13" y="13" width="1" height="1" fill="#fff"/><rect x="15" y="13" width="1" height="1" fill="#fff"/><rect x="14" y="14" width="1" height="1" fill="#fff"/><rect x="13" y="15" width="1" height="1" fill="#fff"/><rect x="15" y="15" width="1" height="1" fill="#fff"/>',
}

export function sprite(role: Role, pose: Pose) {
  const bob = pose === 'working'
    ? '<animateTransform attributeName="transform" type="translate" values="0 0;0 -1;0 0" dur="0.6s" repeatCount="indefinite"/>'
    : ''
  const fade = pose === 'idle' ? ' opacity="0.55"' : ''
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -1 17 18" width="51" height="54" shape-rendering="crispEdges">' +
    `<g${fade}>${bob}${rects(grid(role))}</g>${BADGES[pose] ?? ''}</svg>`
  )
}

export const GLYPHS: Record<Role, string> = { leader: '♛', scout: '⌕', strategist: '✎', adventurer: '⚔', knight: '⛨' }
export const TITLES: Record<Role, string> = { leader: 'Leader', scout: 'Scout', strategist: 'Strategist', adventurer: 'Adventurer', knight: 'Knight' }

export function roleOf(agentType: string): Role {
  const t = agentType.toLowerCase()
  if (t === 'main') return 'leader'
  if (t.includes('explore') || t.includes('investigat') || t.includes('search')) return 'scout'
  if (t.includes('plan') || t.includes('architect')) return 'strategist'
  if (t.includes('review') || t.includes('audit') || t.includes('security')) return 'knight'
  return 'adventurer'
}

// Dialog box colours, fixed so the bubble reads the same on light and dark themes.
export const BUBBLE = { fill: '#2b2f45', text: '#f4f1e8', error: '#ff8a80' }

// Pixel tail pointing left, the same fill as the bubble so the two join without a seam.
export const TAIL =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 5 7" width="10" height="14" shape-rendering="crispEdges">' +
  ['....#', '...##', '..###', '.####', '..###', '...##', '....#']
    .map((row, y) => `<rect x="${row.indexOf('#')}" y="${y}" width="${row.length - row.indexOf('#')}" height="1" fill="${BUBBLE.fill}"/>`)
    .join('') +
  '</svg>'
