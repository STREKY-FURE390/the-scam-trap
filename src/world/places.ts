/*
 * Things in the street you can use, and where they stand: cash machines,
 * shop QR boards, tea stalls, billboards, power boxes, dropped SIM cards,
 * parked scooters, street dogs and the metro line.
 * Pure data on top of the city layout, so it can be tested.
 */
import { BLOCK, GRID, HALF, ROAD, blockMin, makeCity, rng, roadCenter, type City, type Vec2 } from './city'

export interface Spot extends Vec2 {
  id: string
  /** Which way it faces: (sin ry, cos ry) points at the street. */
  ry: number
}

export interface Places {
  atms: Spot[]
  posters: Spot[]
  stalls: Spot[]
  carts: Spot[]
  boards: Spot[]
  boxes: Spot[]
  sims: Spot[]
  scooters: Spot[]
  vents: Vec2[]
  dogs: Spot[]
}

/** The metro runs east to west above this road. */
export const METRO_ROAD = 2
export const METRO_Z = roadCenter(METRO_ROAD)
export const DECK_Y = 8.6
/** The station sits over the middle of this block. */
export const STATION: Vec2 = { x: blockMin(3) + BLOCK / 2, z: METRO_Z }
/** Pillars stand on the centre line, clear of the junctions. */
export const PILLARS: Vec2[] = Array.from({ length: GRID }, (_, i) => [-14.5, 14.5].map((o) => ({ x: blockMin(i) + BLOCK / 2 + o, z: METRO_Z }))).flat()

const near = (p: Vec2, list: Vec2[], d: number) => list.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < d)

export function makePlaces(city: City): Places {
  const r = rng(77)
  for (let i = 0; i < 6; i++) r()
  const doors = city.hideouts.map((h) => h.door)

  // Every stretch of wall that looks onto a pavement.
  const walls: (Vec2 & { ry: number; h: number; len: number })[] = []
  for (const b of city.buildings) {
    const bx = Math.floor((b.x + HALF - ROAD) / (BLOCK + ROAD))
    const bz = Math.floor((b.z + HALF - ROAD) / (BLOCK + ROAD))
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = b.x + nx * (b.w / 2)
      const z = b.z + nz * (b.d / 2)
      const edge = nx ? (nx > 0 ? blockMin(bx) + BLOCK - x : x - blockMin(bx)) : nz > 0 ? blockMin(bz) + BLOCK - z : z - blockMin(bz)
      if (edge > 8) continue
      walls.push({ x, z, ry: Math.atan2(nx, nz), h: b.h, len: nx ? b.d : b.w })
    }
  }
  const taken: Vec2[] = [...doors]
  /** Picks wall spots, spread out and clear of doors, callers and each other. */
  const alongWalls = (id: string, n: number, out: number, apart: number, clear: number, ok: (w: (typeof walls)[number]) => boolean = () => true): Spot[] => {
    const got: Spot[] = []
    for (let tries = 0; tries < 4000 && got.length < n; tries++) {
      const w = walls[Math.floor(r() * walls.length)]
      if (!ok(w)) continue
      const u = (r() - 0.5) * Math.max(0, w.len - 4)
      const s = Math.sin(w.ry)
      const c = Math.cos(w.ry)
      const p = { x: w.x + s * out + c * u, z: w.z + c * out - s * u }
      if (near(p, taken, clear) || near(p, got, apart) || near(p, city.callerSpots, 2.6)) continue
      got.push({ id: `${id}-${got.length}`, ...p, ry: w.ry })
      taken.push(p)
    }
    return got
  }

  // Billboards hang higher up, so they get first pick of the tall walls.
  const boards: Spot[] = []
  for (let tries = 0; tries < 3000 && boards.length < 8; tries++) {
    const w = walls[Math.floor(r() * walls.length)]
    if (w.h < 16 || w.len < 11) continue
    const p = { x: w.x + Math.sin(w.ry) * 0.35, z: w.z + Math.cos(w.ry) * 0.35 }
    if (near(p, boards, 62) || Math.abs(p.z - METRO_Z) < 20) continue
    boards.push({ id: `board-${boards.length}`, ...p, ry: w.ry })
  }

  const atms = alongWalls('atm', 8, 0.42, 50, 4)
  const stalls = alongWalls('stall', 6, 1.0, 55, 5)
  const carts = alongWalls('cart', 10, 1.0, 24, 5)
  const posters = alongWalls('qr', 14, 0.05, 30, 3)

  // Kerb-side things use stretches of kerb that hold no lamp, bin or bench.
  const boxes: Spot[] = []
  const scooters: Spot[] = []
  const dogs: Spot[] = []
  for (let i = 0; i < GRID; i++)
    for (let j = 0; j < GRID; j++) {
      const x0 = blockMin(i)
      const z0 = blockMin(j)
      if ((i * 5 + j * 3) % 4 === 0) boxes.push({ id: `box-${boxes.length}`, x: x0 + 0.9, z: z0 + 34, ry: Math.PI / 2 })
      if (r() < 0.62) {
        // A row at the kerb, noses to the pavement.
        const n = 3 + Math.floor(r() * 4)
        const side = r() < 0.5
        for (let k = 0; k < n; k++) {
          const o = (side ? 20 : 34) + k * 0.95 + r() * 0.12
          const lean = (r() - 0.5) * 0.22
          scooters.push(side ? { id: '', x: x0 + o, z: z0 - 1.15, ry: lean } : { id: '', x: x0 + BLOCK + 1.15, z: z0 + o, ry: -Math.PI / 2 + lean })
        }
      }
    }
  for (let tries = 0; tries < 400 && dogs.length < 7; tries++) {
    const w = walls[Math.floor(r() * walls.length)]
    const u = (r() - 0.5) * (w.len - 5)
    const s = Math.sin(w.ry)
    const c = Math.cos(w.ry)
    const p = { x: w.x + s * 0.75 + c * u, z: w.z + c * 0.75 - s * u }
    if (near(p, taken, 2.4) || near(p, dogs, 60)) continue
    dogs.push({ id: `dog-${dogs.length}`, ...p, ry: w.ry + (r() - 0.5) * 1.6 })
    taken.push(p)
  }

  // SIM cards the callers threw away: on pavements, anywhere in town.
  const sims: Spot[] = []
  for (let tries = 0; tries < 4000 && sims.length < 16; tries++) {
    const a = city.waypoints[Math.floor(r() * city.waypoints.length)]
    const p = { x: a.x + (r() - 0.5) * 1.6, z: a.z + (r() - 0.5) * 1.6 }
    if (near(p, sims, 34) || Math.hypot(p.x, p.z) < 18) continue
    sims.push({ id: `sim-${sims.length}`, ...p, ry: r() * 6 })
  }

  // Steam from drain covers, beside the wheel tracks.
  const vents: Vec2[] = []
  for (let i = 0; i < 12; i++) {
    const k = Math.floor(r() * (GRID + 1))
    const a = blockMin(Math.floor(r() * GRID)) + 8 + r() * (BLOCK - 16)
    vents.push(r() < 0.5 ? { x: roadCenter(k) + 5.6, z: a } : { x: a, z: roadCenter(k) - 5.6 })
  }

  return { atms, posters, stalls, carts, boards, boxes, sims, scooters, vents, dogs }
}

/** The one city everyone plays in. */
export const CITY = makeCity(7)
export const PLACES = makePlaces(CITY)

/** Named points that missions send you to. */
export function placeAt(name: string): Vec2 {
  const [kind, id] = name.split(':')
  if (kind === 'door') return CITY.hideouts.find((h) => h.ringId === id)!.door
  if (kind === 'corner') {
    const [i, k] = id.split(',').map(Number)
    return { x: roadCenter(i) + ROAD / 2 + 2, z: roadCenter(k) + ROAD / 2 + 2 }
  }
  if (kind === 'park') return { x: CITY.parks[+id].x + 4.6, z: CITY.parks[+id].z }
  if (kind === 'bank') return PLACES.atms[+id]
  if (kind === 'station') return { x: STATION.x, z: STATION.z + ROAD / 2 + 2 }
  throw new Error(`Unknown place ${name}`)
}
