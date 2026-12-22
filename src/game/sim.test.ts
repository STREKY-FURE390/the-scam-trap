import { describe, expect, it } from 'vitest'
import { DAYS, TEMPLATES } from '../data/feed'
import { DIFFICULTIES } from '../data/meta'
import { act, answer, applyDay, flagIds, newRun, report, resolveBreach, revealFlag, runReport, startDay, summarizeDay, tick, tplOf, verify } from './sim'
import { isSolved, makeCircuit, powered, rotateAt } from './circuit'
import type { DayState, Difficulty } from './types'

const DT = 0.1

/** Plays one day with a policy that runs whenever a card is on screen. */
function playDay(dayIdx: number, d: Difficulty, money: number, policy: (s: DayState) => DayState, opts: { breatheAbove?: number } = {}) {
  let s = startDay(dayIdx, d, money, 42)
  let guard = 0
  while (!s.over && guard++ < 20000) {
    s = policy(s)
    const breathing = opts.breatheAbove !== undefined && s.panic > opts.breatheAbove
    s = tick(s, DT, breathing)
  }
  return s
}

/** Expert: waits ~2 s to read, taps every clue, then trusts real items and reports scams. */
const expert = (s: DayState) => {
  for (const it of s.items) {
    if (s.t - it.born < 2) continue
    const t = tplOf(it)
    for (const f of flagIds(t)) s = revealFlag(s, it.uid, f)
    s = t.truth === 'real' ? (t.channel === 'call' ? answer(s, it.uid) : act(s, it.uid)) : report(s, it.uid)
  }
  return s
}
/** Trusts everything the moment it arrives. */
const gullible = (s: DayState) => {
  for (const it of s.items) s = tplOf(it).channel === 'call' ? act(s, it.uid) : act(s, it.uid)
  return s
}
/** Blocks everything. */
const paranoid = (s: DayState) => {
  for (const it of s.items) s = report(s, it.uid)
  return s
}
/** Never touches the phone. */
const frozen = (s: DayState) => s

function playRun(d: Difficulty, policy: (s: DayState) => DayState, opts?: { breatheAbove?: number }) {
  let run = newRun(d)
  while (!run.finished) {
    const day = playDay(run.dayIdx, d, run.money, policy, opts)
    run = applyDay(run, summarizeDay(day))
  }
  return run
}

describe('content', () => {
  it('every scripted id exists and every clue marker matches a flag', () => {
    for (const day of DAYS) for (const s of [...day.script, ...day.fillers.map((id) => ({ id }))]) expect(TEMPLATES[s.id], s.id).toBeTruthy()
    for (const t of Object.values(TEMPLATES)) {
      const marked = [...t.body.matchAll(/\[\[(\w+)\|/g)].map((m) => m[1])
      expect(marked.sort(), t.id).toEqual(Object.keys(t.flags).sort())
      if (t.truth === 'scam') expect(t.loss ?? t.familyLoss, t.id).toBeGreaterThan(0)
    }
  })
  it('every task can be completed by a real item that day', () => {
    for (const day of DAYS) {
      const reals = day.script.map((s) => TEMPLATES[s.id]).filter((t) => t.truth === 'real' && t.task).map((t) => t.task)
      for (const task of day.tasks) if (task.id !== 'amma-safe') expect(reals, `${day.id}:${task.id}`).toContain(task.id)
    }
  })
})

describe('real-time rules', () => {
  it('cards arrive on schedule and time out', () => {
    let s = startDay(0, 'detective', 25000)
    s = tick(s, 2.1, false)
    expect(s.items.map((i) => i.tplId)).toContain('r-salary')
    for (let i = 0; i < 300; i++) s = tick(s, DT, false)
    expect(s.log.find((r) => r.tplId === 'r-salary')?.verdict).toBe('missed')
  })

  it('urgent scams build panic; breathing brings it down', () => {
    let s = startDay(0, 'detective', 25000)
    for (let i = 0; i < 120; i++) s = tick(s, DT, false) // to t=12: kyc scam is on screen
    const before = s.panic
    expect(before).toBeGreaterThan(0)
    for (let i = 0; i < 10; i++) s = tick(s, DT, true)
    expect(s.panic).toBeLessThan(before)
  })

  it('panic at 100 forces a tap on the most urgent card', () => {
    let s = startDay(0, 'cybercop', 25000)
    s = tick(s, 8.1, false)
    s = { ...s, panic: 99.9 }
    s = tick(s, 0.5, false)
    expect(s.panicTaps).toBe(1)
    expect(s.log.at(-1)?.verdict).toBe('panic')
  })

  it('verifying freezes the card and reveals the truth', () => {
    let s = startDay(0, 'detective', 25000)
    s = tick(s, 8.1, false)
    const kyc = s.items.find((i) => i.tplId === 's-kyc')!
    s = verify(s, kyc.uid)
    for (let i = 0; i < DIFFICULTIES.detective.verify * 10 + 2; i++) s = tick(s, DT, false)
    expect(s.items.find((i) => i.uid === kyc.uid)?.verified).toBe(true)
  })

  it('answering a scam call then hanging up counts as a hang-up', () => {
    let s = startDay(1, 'detective', 25000)
    s = tick(s, 3.1, false)
    const call = s.items.find((i) => i.tplId === 'c-fake-bank')!
    s = answer(s, call.uid)
    expect(s.items[0].answered).toBe(true)
    s = report(s, call.uid)
    expect(s.log.at(-1)?.hungUp).toBe(true)
    expect(summarizeDay({ ...s, over: 'time' }).hungUp).toBe(1)
  })

  it('ignoring Amma’s scam forward costs the family', () => {
    let s = startDay(2, 'detective', 25000)
    for (let i = 0; i < 300; i++) s = tick(s, DT, false)
    expect(s.log.find((r) => r.tplId === 'a-power')?.familyLoss).toBe(15000)
  })
})

describe('whole runs', () => {
  it('an expert run is flawless and earns S / guardian', () => {
    for (const d of ['rookie', 'detective', 'cybercop'] as Difficulty[]) {
      const run = playRun(d, expert)
      const r = runReport(run)
      expect(r.scamsFellFor, d).toBe(0)
      expect(r.familyLoss, d).toBe(0)
      expect(r.tasksDone, d).toBe(r.tasksTotal)
      expect(r.ending.id, d).toBe('guardian')
      expect(r.grade, d).toBe('S')
    }
  })
  it('a gullible run goes broke', () => {
    const r = runReport(playRun('detective', gullible))
    expect(r.ending.id).toBe('trapped')
    expect(r.grade).toBe('F')
  })
  it('a paranoid run keeps money but fails life', () => {
    const r = runReport(playRun('detective', paranoid))
    expect(r.scamsFellFor).toBe(0)
    expect(r.ending.id).toBe('overblocker')
    expect(r.tasksDone).toBeLessThan(r.tasksTotal)
  })
  it('a frozen player gets panic-tapped into trouble', () => {
    const r = runReport(playRun('detective', frozen))
    expect(r.panicTaps).toBeGreaterThan(0)
    expect(['burnout', 'hardlesson', 'trapped']).toContain(r.ending.id)
  })
  it('a frozen player who breathes avoids panic taps', () => {
    const r = runReport(playRun('detective', frozen, { breatheAbove: 70 }))
    expect(r.panicTaps).toBe(0)
  })
})

describe('night ops', () => {
  it('every ring template exists and is a scam', async () => {
    const { RINGS } = await import('../data/rings')
    for (const r of RINGS) for (const id of r.templates) expect(TEMPLATES[id]?.truth, id).toBe('scam')
  })

  it('a busted ring stops sending its scams', () => {
    let s = startDay(0, 'detective', 25000, 7, ['kyc'])
    for (let i = 0; i < 400; i++) s = tick(s, 0.25, false)
    expect(s.log.some((r) => r.tplId === 's-kyc' || r.tplId === 's-otp-forward')).toBe(false)
    let t = startDay(0, 'detective', 25000, 7)
    for (let i = 0; i < 400; i++) t = tick(t, 0.25, false)
    expect(t.log.some((r) => r.tplId === 's-kyc')).toBe(true)
  })

  it('reporting a scam with a clue gives a lead on its ring', () => {
    let s = startDay(0, 'detective', 25000, 7)
    while (!s.items.some((i) => i.tplId === 's-kyc')) s = tick(s, 0.25, false)
    const it = s.items.find((i) => i.tplId === 's-kyc')!
    s = revealFlag(s, it.uid, flagIds(TEMPLATES['s-kyc'])[0])
    s = report(s, it.uid)
    s = { ...s, over: 'time' }
    expect(summarizeDay(s).leads).toContain('kyc')
  })

  it('a solved breach busts the ring and adds score', () => {
    let run = newRun('detective')
    run = resolveBreach(run, 'kyc', true)
    run = resolveBreach(run, 'upi', false)
    expect(run.busted).toEqual(['kyc'])
    expect(run.burned).toEqual(['upi'])
    expect(runReport(run).ringsBusted).toBe(1)
  })
})

describe('circuit puzzle', () => {
  it('generates solvable, unsolved puzzles', () => {
    for (let seed = 1; seed < 60; seed++) {
      for (const size of [4, 5]) {
        const c = makeCircuit(size, seed)
        expect(isSolved(c)).toBe(false)
        expect(isSolved({ ...c, tiles: c.solution })).toBe(true)
        // Every tile is just a rotation of its answer.
        c.tiles.forEach((m, k) => expect([0, 1, 2, 3].some((n) => spin(m, n) === c.solution[k])).toBe(true))
      }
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

const spin = (m: number, n: number) => {
  for (let k = 0; k < n; k++) m = ((m << 1) | (m >> 3)) & 15
  return m
}
