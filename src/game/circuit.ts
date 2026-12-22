/*
 * Circuit-routing hack puzzle. Each tile has connections on its four sides
 * (bit mask N=1 E=2 S=4 W=8). Rotate tiles until a line runs from the
 * Cyber Cell on the left edge to the scam server on the right edge.
 */
export const N = 1
export const E = 2
export const S = 4
export const W = 8

export interface Circuit {
  size: number
  tiles: number[] // row-major masks
  startRow: number // source enters (0, startRow) from the west
  endRow: number // sink leaves (size-1, endRow) to the east
  /** The intended answer (used by tests and the reveal on failure). */
  solution: number[]
  /** Tiles on the intended path. */
  path: number[]
}

export const rotate = (m: number) => ((m << 1) | (m >> 3)) & 15

function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

const DIRS: [number, number, number, number][] = [
  // dx, dy, bit here, bit on neighbour
  [0, -1, N, S],
  [1, 0, E, W],
  [0, 1, S, N],
  [-1, 0, W, E],
]

/** A solvable puzzle, scrambled so it does not start solved. */
export function makeCircuit(size: number, seed: number): Circuit {
  const r = rng(seed)
  const startRow = Math.floor(r() * size)
  const endRow = Math.floor(r() * size)
  const maxLen = Math.floor(size * size * 0.6)
  let path: [number, number][] = []
  for (let attempt = 0; attempt < 400 && !path.length; attempt++) {
    const p: [number, number][] = [[0, startRow]]
    const seen = new Set([`0,${startRow}`])
    while (p.length < maxLen) {
      const [x, y] = p[p.length - 1]
      if (x === size - 1 && y === endRow) break
      const opts = DIRS.map(([dx, dy]) => [x + dx, y + dy] as [number, number]).filter(([nx, ny]) => nx >= 0 && ny >= 0 && nx < size && ny < size && !seen.has(`${nx},${ny}`))
      if (!opts.length) break
      // Lean towards the exit so paths stay readable.
      opts.sort((a, b) => Math.abs(a[0] - (size - 1)) + Math.abs(a[1] - endRow) - (Math.abs(b[0] - (size - 1)) + Math.abs(b[1] - endRow)))
      const pick = r() < 0.55 ? opts[0] : opts[Math.floor(r() * opts.length)]
      p.push(pick)
      seen.add(`${pick[0]},${pick[1]}`)
    }
    const [lx, ly] = p[p.length - 1]
    if (lx === size - 1 && ly === endRow && p.length >= size) path = p
  }
  if (!path.length) {
    // Fallback: straight across, then down/up the last column.
    path = []
    for (let x = 0; x < size; x++) path.push([x, startRow])
    for (let y = startRow; y !== endRow; ) path.push([size - 1, (y += endRow > y ? 1 : -1)])
  }

  const tiles = Array.from({ length: size * size }, () => [5, 3, 7][Math.floor(r() * 3)])
  path.forEach(([x, y], i) => {
    let m = 0
    const prev = i === 0 ? [x - 1, y] : path[i - 1]
    const next = i === path.length - 1 ? [x + 1, y] : path[i + 1]
    for (const [px, py] of [prev, next]) {
      for (const [dx, dy, bit] of DIRS) if (px === x + dx && py === y + dy) m |= bit
    }
    tiles[y * size + x] = m
  })
  const c: Circuit = { size, tiles: tiles.map((t) => spin(t, Math.floor(r() * 4))), startRow, endRow, solution: tiles, path: path.map(([x, y]) => y * size + x) }
  if (isSolved(c)) c.tiles[startRow * size] = rotate(c.tiles[startRow * size])
  if (isSolved(c)) c.tiles[startRow * size] = rotate(c.tiles[startRow * size])
  return c
}

const spin = (m: number, times: number) => {
  for (let i = 0; i < times; i++) m = rotate(m)
  return m
}

export function rotateAt(c: Circuit, i: number): Circuit {
  const tiles = [...c.tiles]
  tiles[i] = rotate(tiles[i])
  return { ...c, tiles }
}

/** Every tile index the signal reaches from the source. */
export function powered(c: Circuit): Set<number> {
  const { size, tiles, startRow } = c
  const out = new Set<number>()
  const first = startRow * size
  if (!(tiles[first] & W)) return out
  const q = [first]
  out.add(first)
  while (q.length) {
    const i = q.shift()!
    const x = i % size
    const y = Math.floor(i / size)
    for (const [dx, dy, bit, back] of DIRS) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue
      const j = ny * size + nx
      if (out.has(j) || !(tiles[i] & bit) || !(tiles[j] & back)) continue
      out.add(j)
      q.push(j)
    }
  }
  return out
}

export function isSolved(c: Circuit): boolean {
  const end = c.endRow * c.size + c.size - 1
  return powered(c).has(end) && !!(c.tiles[end] & E)
}
