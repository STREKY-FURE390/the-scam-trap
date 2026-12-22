import { describe, expect, it } from 'vitest'
import { isSolved, makeCircuit, powered, rotate, rotateAt } from './circuit'

const spin = (m: number, n: number) => {
  for (let k = 0; k < n; k++) m = rotate(m)
  return m
}

describe('hacking puzzle', () => {
  it('is always solvable and never starts solved, at every size used', () => {
    for (const size of [3, 4, 5])
      for (let seed = 1; seed < 200; seed++) {
        const c = makeCircuit(size, seed * 7919)
        expect(isSolved(c), `size ${size} seed ${seed}`).toBe(false)
        expect(isSolved({ ...c, tiles: c.solution })).toBe(true)
        c.tiles.forEach((m, k) => expect([0, 1, 2, 3].some((n) => spin(m, n) === c.solution[k])).toBe(true))
      }
  })
  it('rotating four times is a no-op and power follows connections', () => {
    const c = makeCircuit(5, 3)
    let t = c
    for (let n = 0; n < 4; n++) t = rotateAt(t, 7)
    expect(t.tiles).toEqual(c.tiles)
    expect(powered({ ...c, tiles: c.solution }).size).toBeGreaterThanOrEqual(c.path.length)
  })
})
