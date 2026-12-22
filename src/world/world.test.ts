import { describe, expect, it } from 'vitest'
import { RINGS } from '../data/rings'
import { BLOCK, GRID, HALF, blockMin, collide, makeCity } from './city'
import { CITY_DIFF, breachHideout, cityReport, hackCaller, hackCamera, newWorld, resolveVictim, tickWorld, type WorldState } from './rules'

const inside = (p: { x: number; z: number }, b: { x: number; z: number; w: number; d: number }) => Math.abs(p.x - b.x) < b.w / 2 && Math.abs(p.z - b.z) < b.d / 2

describe('city layout', () => {
  const city = makeCity(7)
  it('keeps buildings inside their blocks and off the roads', () => {
    expect(city.buildings.length).toBeGreaterThan(60)
    for (const b of city.buildings) {
      const bx = Math.floor((b.x - blockMin(0)) / (BLOCK + 14))
      const x0 = blockMin(bx)
      expect(b.x - b.w / 2).toBeGreaterThanOrEqual(x0)
      expect(b.x + b.w / 2).toBeLessThanOrEqual(x0 + BLOCK)
    }
  })
  it('has walkable sidewalks, caller spots and hideout doors outside buildings', () => {
    expect(city.waypoints).toHaveLength(GRID * GRID * 4)
    for (const p of [...city.waypoints, ...city.callerSpots, ...city.hideouts.map((h) => h.door)]) {
      expect(city.buildings.some((b) => inside(p, b))).toBe(false)
      expect(Math.abs(p.x)).toBeLessThan(HALF)
    }
    city.links.forEach((l) => expect(l.length).toBeGreaterThan(1))
  })
  it('gives every ring a hideout and two callers', () => {
    for (const r of RINGS) {
      expect(city.hideouts.filter((h) => h.ringId === r.id)).toHaveLength(1)
      expect(city.people.filter((p) => p.role === 'caller' && p.ringId === r.id)).toHaveLength(2)
    }
    expect(city.cameras.length).toBeGreaterThan(5)
  })
  it('lets the player walk to every hideout, caller and street corner', () => {
    // Flood-fill the walkable city from the start, on a 0.5 m grid.
    const n = Math.floor(HALF * 4)
    const key = (x: number, z: number) => Math.round((x + HALF) * 2) * (n + 1) + Math.round((z + HALF) * 2)
    const free = (x: number, z: number) => Math.abs(x) < HALF - 1 && Math.abs(z) < HALF - 1 && !city.buildings.some((b) => Math.abs(x - b.x) < b.w / 2 + 0.45 && Math.abs(z - b.z) < b.d / 2 + 0.45)
    const seen = new Set([key(38, 38)])
    const q: [number, number][] = [[38, 38]]
    for (let i = 0; i < q.length; i++) {
      const [x, z] = q[i]
      for (const [dx, dz] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
        const k = key(x + dx, z + dz)
        if (seen.has(k) || !free(x + dx, z + dz)) continue
        seen.add(k)
        q.push([x + dx, z + dz])
      }
    }
    for (const p of [...city.waypoints, ...city.callerSpots, ...city.hideouts.map((h) => h.door), ...city.cameras]) {
      const near = [-1, -0.5, 0, 0.5, 1].some((dx) => [-1, -0.5, 0, 0.5, 1].some((dz) => seen.has(key(Math.round(p.x * 2) / 2 + dx, Math.round(p.z * 2) / 2 + dz))))
      expect(near, JSON.stringify(p)).toBe(true)
    }
  })
  it('never lets the player walk into a building', () => {
    const b = city.buildings[0]
    const p = collide(city, { x: b.x, z: b.z }, 0.4)
    expect(inside(p, b)).toBe(false)
  })
})

const run = (s: WorldState, seconds: number, ids = [20, 21, 22, 23]) => {
  for (let i = 0; i < seconds * 10 && !s.over; i++) s = tickWorld(s, 0.1, ids)
  return s
}

describe('city rules', () => {
  it('starts scam calls, and unanswered ones cost the city', () => {
    let s = newWorld('detective', 3)
    while (!s.victims.length) s = tickWorld(s, 0.1, [20, 21, 22])
    const v = s.victims[0]
    s = run({ ...s, nextVictimAt: 1e9 }, CITY_DIFF.detective.victimTime + 1)
    expect(s.stolen).toBe(v.amount)
    expect(s.lessons.length).toBe(1)
  })
  it('cutting a call saves the money and leads to the hideout', () => {
    let s = newWorld('rookie', 3)
    while (!s.victims.length) s = tickWorld(s, 0.1, [20, 21])
    const v = s.victims[0]
    s = resolveVictim(s, v.id, true)
    expect(s.saved).toBe(v.amount)
    expect(s.victims).toHaveLength(0)
    expect(s.revealedHideouts).toContain(v.ringId)
  })
  it('detective needs two leads on a ring before its hideout shows', () => {
    let s = newWorld('detective')
    s = hackCaller(s, 0, 'kyc', true)
    expect(s.revealedHideouts).toEqual([])
    s = hackCaller(s, 1, 'kyc', true)
    expect(s.revealedHideouts).toEqual(['kyc'])
  })
  it('a failed hack gives no lead', () => {
    const s = hackCaller(newWorld('rookie'), 0, 'kyc', false)
    expect(s.leads).toEqual({})
    expect(s.hackedCallers).toEqual([])
  })
  it('cameras expose callers once', () => {
    let s = hackCamera(newWorld('rookie'), 'cam-1-1', [0, 1])
    expect(s.exposedCallers).toEqual([0, 1])
    s = hackCamera(s, 'cam-1-1', [2])
    expect(s.exposedCallers).toEqual([0, 1])
  })
  it('taking down enough rings wins; busted rings stop calling', () => {
    let s = newWorld('rookie', 9)
    for (const id of ['kyc', 'arrest']) s = breachHideout(s, id, true)
    expect(s.over).toBeNull()
    s = run(s, 400)
    expect(s.victims.concat().every((v) => !['kyc', 'arrest'].includes(v.ringId))).toBe(true)
    s = breachHideout({ ...s, over: null, stolen: 0 }, 'upi', true)
    expect(s.over).toBe('win')
    expect(cityReport(s).grade).toBe('S')
  })
  it('ignoring every call loses the city', () => {
    const s = run(newWorld('cybercop', 5), 3600, [20, 21, 22, 23, 24, 25])
    expect(s.over).toBe('lose')
    expect(cityReport(s).grade).toBe('F')
  })
})
