/*
 * The open city: a deterministic grid of blocks, buildings, sidewalks,
 * street cameras, ring hideouts and the people who live there.
 * Pure data, no rendering, so it can be tested.
 */
import { RINGS } from '../data/rings'

export const GRID = 6
export const BLOCK = 44
export const ROAD = 14
export const WALK = 4 // sidewalk band inside each block
export const SIZE = GRID * BLOCK + (GRID + 1) * ROAD
export const HALF = SIZE / 2

export interface Vec2 {
  x: number
  z: number
}

export interface Building {
  id: number
  x: number
  z: number
  w: number
  d: number
  h: number
  hue: number
  neon: number | null // sign colour index, or none
  hideoutOf: string | null
}

export interface Camera {
  id: string
  x: number
  z: number
}

export interface Hideout {
  ringId: string
  building: number
  /** Where the player stands to breach it (the building's door). */
  door: Vec2
}

export type Role = 'citizen' | 'caller'

export interface Person {
  id: number
  name: string
  age: number
  job: string
  fact: string
  role: Role
  ringId: string | null
  /** Clothes colour. */
  color: number
  speed: number
  start: number // waypoint index
}

export interface City {
  buildings: Building[]
  parks: { x: number; z: number }[]
  waypoints: Vec2[]
  links: number[][]
  cameras: Camera[]
  hideouts: Hideout[]
  people: Person[]
  /** Spots where callers stand. */
  callerSpots: Vec2[]
}

export function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

/** Left/top edge of block i. */
export const blockMin = (i: number) => -HALF + ROAD + i * (BLOCK + ROAD)
/** Centre line of road k (0..GRID). */
export const roadCenter = (k: number) => -HALF + ROAD / 2 + k * (BLOCK + ROAD)

const FIRST = ['Lata', 'Ravi', 'Meena', 'Arun', 'Kavya', 'Suresh', 'Divya', 'Imran', 'Pooja', 'Harish', 'Asha', 'Vikram', 'Nisha', 'Gopal', 'Farah', 'Kiran', 'Rekha', 'Manoj', 'Sneha', 'Joseph', 'Anil', 'Zoya', 'Prakash', 'Shalini', 'Deepak', 'Uma', 'Rahul', 'Bindu', 'Naveen', 'Geeta']
const LAST = ['Rao', 'Iyer', 'Shetty', 'Khan', 'Nair', 'Gowda', 'Menon', 'Reddy', 'Das', 'Pillai', 'Kulkarni', 'Fernandes', 'Hegde', 'Murthy', 'Joshi']
const JOBS = ['Retired teacher', 'Auto driver', 'Nurse', 'Software tester', 'College student', 'Shop owner', 'Delivery rider', 'Bank clerk', 'Chef', 'Security guard', 'Pharmacist', 'Tailor', 'Call-centre agent', 'Electrician', 'Homemaker', 'Gym trainer']
const FACTS = [
  'Saving up for a daughter’s wedding',
  'Just got a first salary',
  'Sends money home every month',
  'Selling an old phone online',
  'Waiting for a parcel from BazaarHub',
  'Recently opened a PayNow account',
  'Lives alone since last year',
  'Forwards every message to the family group',
  'Applied for ten jobs this week',
  'Has a pension landing on the 1st',
  'Booked a train ticket for Diwali',
  'Trusts anyone who sounds official',
  'Lost ₹2,000 to a fake link last year',
  'Never shares OTPs. Good habit.',
  'Uses the same PIN everywhere',
]
const CALLER_FACTS = ['Phone never leaves the ear', 'Carries three SIM cards', 'Reads from a printed script', 'Keeps glancing at the street', 'Two phones, both ringing']
const CLOTHES = [0x8a3b3b, 0x3b5f8a, 0x6b8a3b, 0x8a6b3b, 0x5b3b8a, 0x3b8a7a, 0x9a9a9a, 0xb07a3a, 0x50555f, 0xa04e78, 0x4e78a0, 0xc2b280]

export function makeCity(seed = 7, people = 64): City {
  const r = rng(seed)
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]

  // Parks: a few blocks with no buildings.
  const parkSet = new Set(['1,4', '4,1', '3,3'])
  const parks: City['parks'] = []
  const buildings: Building[] = []
  for (let bx = 0; bx < GRID; bx++) {
    for (let bz = 0; bz < GRID; bz++) {
      const x0 = blockMin(bx)
      const z0 = blockMin(bz)
      if (parkSet.has(`${bx},${bz}`)) {
        parks.push({ x: x0 + BLOCK / 2, z: z0 + BLOCK / 2 })
        continue
      }
      const inner = BLOCK - WALK * 2
      const centre = Math.hypot(bx - 2.5, bz - 2.5)
      const tall = 1 + Math.max(0, 2.5 - centre) * 0.8 // downtown in the middle
      if (r() < 0.25) {
        // One big building.
        buildings.push(mkBuilding(buildings.length, x0 + BLOCK / 2, z0 + BLOCK / 2, inner - 2, inner - 2, (14 + r() * 30) * tall))
      } else {
        const lot = inner / 2
        for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          if (r() < 0.12) continue // small plaza
          const w = lot - 2 - r() * 3
          const d = lot - 2 - r() * 3
          buildings.push(mkBuilding(buildings.length, x0 + WALK + lot * i + lot / 2, z0 + WALK + lot * j + lot / 2, w, d, (8 + r() * 26) * tall))
        }
      }
    }
  }
  function mkBuilding(id: number, x: number, z: number, w: number, d: number, h: number): Building {
    return { id, x, z, w, d, h: Math.round(h), hue: r(), neon: r() < 0.3 ? Math.floor(r() * 3) : null, hideoutOf: null }
  }

  // Sidewalk graph: 4 corners per block, linked around the block and across roads.
  const waypoints: Vec2[] = []
  const idx = (bx: number, bz: number, c: number) => (bx * GRID + bz) * 4 + c
  const off = WALK / 2
  for (let bx = 0; bx < GRID; bx++)
    for (let bz = 0; bz < GRID; bz++) {
      const x0 = blockMin(bx) + off
      const z0 = blockMin(bz) + off
      const x1 = blockMin(bx) + BLOCK - off
      const z1 = blockMin(bz) + BLOCK - off
      waypoints.push({ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 })
    }
  const links: number[][] = waypoints.map(() => [])
  const link = (a: number, b: number) => {
    links[a].push(b)
    links[b].push(a)
  }
  for (let bx = 0; bx < GRID; bx++)
    for (let bz = 0; bz < GRID; bz++) {
      for (let c = 0; c < 4; c++) link(idx(bx, bz, c), idx(bx, bz, (c + 1) % 4))
      if (bx < GRID - 1) {
        link(idx(bx, bz, 1), idx(bx + 1, bz, 0))
        link(idx(bx, bz, 2), idx(bx + 1, bz, 3))
      }
      if (bz < GRID - 1) {
        link(idx(bx, bz, 3), idx(bx, bz + 1, 0))
        link(idx(bx, bz, 2), idx(bx, bz + 1, 1))
      }
    }

  // Street cameras at some intersections (on a corner, out of the road).
  const cameras: Camera[] = []
  for (let kx = 1; kx < GRID; kx++)
    for (let kz = 1; kz < GRID; kz++) {
      if ((kx + kz) % 2 === 0 && r() < 0.8) cameras.push({ id: `cam-${kx}-${kz}`, x: roadCenter(kx) + ROAD / 2 + 0.6, z: roadCenter(kz) + ROAD / 2 + 0.6 })
    }

  // One hideout per ring, in distinct blocks, away from the start.
  const hideouts: Hideout[] = []
  const used = new Set<string>()
  const candidates = buildings.filter((b) => Math.hypot(b.x, b.z) > 60).sort(() => r() - 0.5)
  for (const ring of RINGS) {
    const b = candidates.find((c) => {
      const key = `${Math.floor((c.x + HALF) / (BLOCK + ROAD))},${Math.floor((c.z + HALF) / (BLOCK + ROAD))}`
      if (used.has(key) || c.hideoutOf) return false
      used.add(key)
      return true
    })!
    b.hideoutOf = ring.id
    // Door on the side facing the nearest block edge (the sidewalk).
    const bx = Math.floor((b.x + HALF) / (BLOCK + ROAD))
    const bz = Math.floor((b.z + HALF) / (BLOCK + ROAD))
    const cx = blockMin(bx) + BLOCK / 2
    const cz = blockMin(bz) + BLOCK / 2
    const dx = b.x - cx
    const dz = b.z - cz
    const door = Math.abs(dx) >= Math.abs(dz) ? { x: b.x + Math.sign(dx || 1) * (b.w / 2 + 1.2), z: b.z } : { x: b.x, z: b.z + Math.sign(dz || 1) * (b.d / 2 + 1.2) }
    hideouts.push({ ringId: ring.id, building: b.id, door })
  }

  // Spots where callers stand: on sidewalks, spread out.
  const callerSpots: Vec2[] = []
  while (callerSpots.length < RINGS.length * 2) {
    const a = waypoints[Math.floor(r() * waypoints.length)]
    const b = waypoints[links[waypoints.indexOf(a)][0]]
    const t = 0.3 + r() * 0.4
    const p = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
    if (Math.hypot(p.x, p.z) > 30 && callerSpots.every((q) => Math.hypot(q.x - p.x, q.z - p.z) > 25)) callerSpots.push(p)
  }

  // People: two callers per ring, the rest citizens.
  const ppl: Person[] = []
  RINGS.forEach((ring, i) => {
    for (let k = 0; k < 2; k++) {
      ppl.push({
        id: ppl.length,
        name: `${pick(FIRST)} ${pick(LAST)}`,
        age: 20 + Math.floor(r() * 25),
        job: pick(['Unemployed', 'Says: “sales”', 'Phone repair shop', 'No registered job']),
        fact: pick(CALLER_FACTS),
        role: 'caller',
        ringId: ring.id,
        color: 0x4a2f3a,
        speed: 0,
        start: i * 2 + k, // index into callerSpots
      })
    }
  })
  while (ppl.length < people + RINGS.length * 2) {
    ppl.push({
      id: ppl.length,
      name: `${pick(FIRST)} ${pick(LAST)}`,
      age: 18 + Math.floor(r() * 60),
      job: pick(JOBS),
      fact: pick(FACTS),
      role: 'citizen',
      ringId: null,
      color: pick(CLOTHES),
      speed: 1.1 + r() * 0.7,
      start: Math.floor(r() * waypoints.length),
    })
  }

  return { buildings, parks, waypoints, links, cameras, hideouts, people: ppl, callerSpots }
}

/** Push a circle at (x, z) with radius rad out of every building. */
export function collide(city: City, p: Vec2, rad: number): Vec2 {
  let { x, z } = p
  for (const b of city.buildings) {
    const hx = b.w / 2 + rad
    const hz = b.d / 2 + rad
    const dx = x - b.x
    const dz = z - b.z
    if (Math.abs(dx) < hx && Math.abs(dz) < hz) {
      const px = hx - Math.abs(dx)
      const pz = hz - Math.abs(dz)
      if (px < pz) x = b.x + Math.sign(dx || 1) * hx
      else z = b.z + Math.sign(dz || 1) * hz
    }
  }
  const lim = HALF - 1
  return { x: Math.max(-lim, Math.min(lim, x)), z: Math.max(-lim, Math.min(lim, z)) }
}
