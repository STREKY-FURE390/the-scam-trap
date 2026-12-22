import { describe, expect, it } from 'vitest'
import { MISSION_COUNT, NIGHTS, RANKS, rankOf } from '../data/nights'
import { RINGS } from '../data/rings'
import { BLOCK, HALF, ROAD, blockMin, collide, roadCenter } from './city'
import { CITY, PILLARS, PLACES, placeAt } from './places'
import { breachHideout, hackCaller, hackCamera, newWorld, perksOf, resolveVictim, tickWorld, type WorldState } from './rules'
import { JOBS, caught, currentStep, findsFor, newNight, ram, storyEvent, storyTick, streetHack, timeLeft } from './story'

const idle = { dist: null, watched: false, arrived: false, hunted: false }

/** Does whatever the current step asks for, once. */
function act(s: WorldState): WorldState {
  const { step } = currentStep(s)!
  const unused = (all: { id: string }[], used: string[]) => all.find((q) => !used.includes(q.id))!.id
  switch (step.do) {
    case 'cut': {
      let w = s
      for (let i = 0; i < 400 && !w.victims.length; i++) w = tickWorld(w, 0.25, [40, 41, 42, 43])
      const v = w.victims[0]
      return storyEvent(resolveVictim(w, v.id, true), 'cut', String(v.id))
    }
    case 'camera': {
      const id = unused(CITY.cameras, s.hackedCams)
      return storyEvent(hackCamera(s, id, []), 'camera', id)
    }
    case 'clone': {
      const p = CITY.people.find((q) => q.ringId === step.ring && !s.hackedCallers.includes(q.id))!
      expect(s.exposedCallers).toContain(p.id)
      return storyEvent(hackCaller(s, p.id, step.ring!, true), 'clone', String(p.id), step.ring)
    }
    case 'breach':
      expect(s.revealedHideouts).toContain(step.ring)
      return storyEvent(breachHideout(s, step.ring!, true), 'breach', step.ring!, step.ring)
    case 'skimmer':
      return streetHack(s, 'skimmer', unused(PLACES.atms, s.skimmers))
    case 'poster':
      return streetHack(s, 'poster', unused(PLACES.posters, s.posters))
    case 'board':
      return streetHack({ ...s, battery: 4 }, 'board', unused(PLACES.boards, s.boards))
    case 'power':
      return streetHack({ ...s, battery: 4 }, 'power', PLACES.boxes[s.story!.count].id)
    case 'signal':
      return streetHack({ ...s, battery: 4 }, 'signal', `sig-${s.story!.count}`)
    case 'collect': {
      const f = findsFor(s).find((q) => !s.story!.done.includes(q.id))
      return storyEvent(s, 'collect', f?.id ?? 'runner')
    }
    case 'tail':
      return storyTick(storyTick(s, 0.1, { ...idle, dist: 20 }), 0.1, { ...idle, dist: 20, arrived: true })
    case 'chase': {
      let w = s
      for (let i = 0; i < 200 && currentStep(w)?.step === step; i++) w = storyTick(w, 0.1, { ...idle, dist: 15 })
      return w
    }
    case 'escape': {
      let w = s
      for (let i = 0; i < 200 && currentStep(w)?.step === step; i++) w = storyTick(w, 0.1, idle)
      return w
    }
    default:
      return storyEvent(s, step.do, step.at ?? 'x')
  }
}

describe('places', () => {
  const lists = { atms: 8, posters: 14, stalls: 6, carts: 10, boards: 8, boxes: 8, sims: 16, dogs: 7 } as const
  it('puts every kind of object in the city', () => {
    for (const [k, n] of Object.entries(lists)) expect(PLACES[k as keyof typeof lists].length, k).toBeGreaterThanOrEqual(n)
  })
  it('can be reached on foot: there is standing room within arm’s length', () => {
    for (const k of ['atms', 'posters', 'stalls', 'boxes', 'sims', 'dogs'] as const)
      for (const p of PLACES[k]) {
        const front = { x: p.x + Math.sin(p.ry) * 1.3, z: p.z + Math.cos(p.ry) * 1.3 }
        const at = k === 'sims' ? p : front
        const free = collide(CITY, at, 0.45)
        expect(Math.hypot(free.x - at.x, free.z - at.z), `${k} ${p.id}`).toBeLessThan(0.01)
      }
  })
  it('keeps pillars out of junctions and out of the lanes', () => {
    for (const p of PILLARS) for (let k = 0; k <= 6; k++) expect(Math.abs(p.x - roadCenter(k))).toBeGreaterThan(ROAD / 2 + 2)
  })
  it('keeps scooters off the lanes and out of buildings', () => {
    for (const s of PLACES.scooters) {
      const free = collide(CITY, s, 0.9)
      expect(Math.hypot(free.x - s.x, free.z - s.z)).toBeLessThan(0.01)
      const off = Math.min(...Array.from({ length: 7 }, (_, k) => Math.min(Math.abs(Math.abs(s.x - roadCenter(k)) - (ROAD / 2 - 1.15)), Math.abs(Math.abs(s.z - roadCenter(k)) - (ROAD / 2 - 1.15)))))
      expect(off).toBeLessThan(0.2)
    }
  })
  it('gives every mission place somewhere to stand', () => {
    for (const n of NIGHTS)
      for (const m of n.missions)
        for (const s of m.steps)
          for (const at of [s.at, s.from]) {
            if (!at || at === 'runner') continue
            const p = placeAt(at)
            expect(Math.abs(p.x)).toBeLessThan(HALF)
            expect(Math.abs(p.z)).toBeLessThan(HALF)
          }
    expect(blockMin(0) + BLOCK).toBeLessThan(HALF)
  })
})

describe('story', () => {
  it('has five nights and twenty missions, and closes every ring exactly once', () => {
    expect(NIGHTS).toHaveLength(5)
    expect(MISSION_COUNT).toBe(20)
    const shut = NIGHTS.flatMap((n) => n.rings)
    expect([...shut].sort()).toEqual(RINGS.map((r) => r.id).sort())
    for (const n of NIGHTS) expect(n.missions.flatMap((m) => m.steps).filter((s) => s.do === 'breach').map((s) => s.ring).sort()).toEqual([...n.rings].sort())
  })

  it.each(NIGHTS.map((n, i) => [n.title, i] as const))('%s can be finished from start to end', (_, i) => {
    let s = newNight('detective', i, 9, 0)
    for (let k = 0; k < 80 && !s.over; k++) s = act(s)
    expect(s.over).toBe('win')
    expect(s.xp).toBeGreaterThan(500)
    expect(s.busted.length).toBe(NIGHTS.slice(0, i + 1).flatMap((n) => n.rings).length)
  })

  it('counts work done before the step that asks for it', () => {
    let s = newNight('rookie', 0, 3, 0)
    s = breachHideout({ ...s, revealedHideouts: ['kyc'] }, 'kyc', true)
    expect(s.over).toBeNull()
    for (let k = 0; k < 20 && !s.over; k++) s = act(s)
    expect(s.over).toBe('win')
  })

  it('ignores things the step did not ask for, and the same thing twice', () => {
    const s = newNight('rookie', 1, 3, 0)
    expect(storyEvent(s, 'poster', 'qr-1')).toBe(s)
    const one = streetHack(s, 'skimmer', 'atm-0')
    expect(one.story!.count).toBe(1)
    expect(streetHack(one, 'skimmer', 'atm-0')).toBe(one)
  })

  it('restarts a timed step when the time runs out', () => {
    let s = newNight('detective', 1, 3, 0)
    s = streetHack(s, 'skimmer', 'atm-0')
    s = storyTick({ ...s, t: 500 }, 0.1, idle)
    expect(s.story).toMatchObject({ mission: 0, step: 0, tries: 1 })
    expect(s.events.at(-1)!.title).toBe('Too late')
    expect(timeLeft(s)).toBeGreaterThan(200)
    // Machines already cleaned stay clean, and there are enough left to finish.
    for (let k = 0; k < 8 && s.story!.mission === 0; k++) s = act(s)
    expect(s.story!.mission).toBe(1)
  })

  it('holds back new scam calls while you are following somebody', () => {
    let s = newNight('cybercop', 1, 3, 0)
    while (currentStep(s)!.step.do !== 'tail') s = act(s)
    s = { ...s, victims: [], nextVictimAt: 0 }
    for (let i = 0; i < 60; i++) s = storyTick({ ...s, t: s.t + 0.5 }, 0.5, { dist: 20, watched: false, arrived: false, hunted: false })
    expect(s.nextVictimAt).toBeGreaterThan(s.t)
    expect(currentStep(s)!.step.do).toBe('tail')
  })

  it('blows a tail if you crowd him, and loses him if you fall behind', () => {
    let s = newNight('detective', 1, 3, 0)
    while (currentStep(s)!.step.do !== 'tail') s = act(s)
    let close = s
    for (let i = 0; i < 40; i++) close = storyTick(close, 0.1, { ...idle, dist: 4 })
    expect(close.events.at(-1)!.title).toBe('He saw you')
    let far = s
    for (let i = 0; i < 90; i++) far = storyTick(far, 0.1, { ...idle, dist: 90 })
    expect(far.events.at(-1)!.title).toBe('You lost him')
    let good = s
    for (let i = 0; i < 600; i++) good = storyTick(good, 0.1, { ...idle, dist: 25, watched: i % 90 < 15 })
    expect(good.story!.tries).toBe(0)
  })

  it('jams the runner’s engine while you stay close, faster if you ram', () => {
    let s = newNight('detective', 1, 3, 0)
    while (currentStep(s)!.step.do !== 'chase') s = act(s)
    const near = storyTick(s, 2, { ...idle, dist: 20 })
    expect(near.story!.meter).toBeCloseTo(0.2)
    expect(ram(near).story!.meter).toBeGreaterThan(near.story!.meter)
  })

  it('picks the passenger up again after a late drop', () => {
    let s = newNight('detective', 2, 3, 0)
    s = act(s)
    expect(currentStep(s)!.step.do).toBe('drop')
    s = storyTick({ ...s, t: s.t + 300 }, 0.1, idle)
    expect(currentStep(s)!.step.do).toBe('lift')
  })

  it('costs money and the step to be caught', () => {
    let s = newNight('detective', 1, 3, 0)
    s = caught(s)
    expect(s.stolen).toBe(15000)
    expect(s.story!.tries).toBe(1)
  })

  it('still ends the night when the city loses too much', () => {
    const s = tickWorld({ ...newNight('detective', 0, 3, 0), stolen: 500000 }, 0.1, [])
    expect(s.over).toBe('lose')
  })
})

describe('street hacks and ranks', () => {
  it('spends battery and refuses when it is flat', () => {
    const s = { ...newWorld('rookie'), battery: 2.5 }
    const a = streetHack(s, 'power', 'box-0')
    expect(a.battery).toBeCloseTo(0.5)
    expect(streetHack(a, 'signal', 'sig-1')).toBe(a)
    expect(streetHack(a, 'chai', 'stall-0').battery).toBe(4)
    expect(tickWorld(a, 11, []).battery).toBeCloseTo(1.5)
  })
  it('protects people you warn', () => {
    let s = newWorld('cybercop', 5)
    for (const id of [40, 41]) s = streetHack(s, 'warn', String(id))
    for (let i = 0; i < 400; i++) s = tickWorld(s, 0.5, [40, 41])
    expect(s.victimsLost).toBe(0)
    expect(s.victims).toHaveLength(0)
  })
  it('pays out each side job once', () => {
    let s = newWorld('rookie')
    for (const p of PLACES.dogs) s = streetHack(s, 'dog', p.id)
    expect(s.events.filter((e) => e.title.includes('Good dog'))).toHaveLength(1)
    expect(JOBS.every((j) => j.total > 0)).toBe(true)
  })
  it('ranks up with experience', () => {
    expect(rankOf(0)).toBe(0)
    expect(rankOf(RANKS[3].xp)).toBe(3)
    expect(perksOf({ baseXp: 99999, xp: 0 }).battery).toBe(6)
    expect(perksOf({ baseXp: 0, xp: 0 }).reach).toBe(1)
  })
})
