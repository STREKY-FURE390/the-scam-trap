import { describe, expect, it } from 'vitest'
import { DAYS } from '../data/feed'
import { act, answer, flagIds, report, revealFlag, startDay, summarizeDay, tick, tplOf } from './sim'
import type { DayState, Difficulty } from './types'

/**
 * A believable human: handles one card at a time, needs `read` seconds per card,
 * finds one clue, gets `accuracy` of decisions right, never breathes.
 */
function human(read: number, accuracy: number, seed: number) {
  let busyUntil = 0
  let r = seed
  const rnd = () => ((r = (r * 1103515245 + 12345) % 2147483648) / 2147483648)
  return (s: DayState) => {
    if (s.t < busyUntil || !s.items.length) return s
    const it = [...s.items].sort((a, b) => a.expires - b.expires)[0]
    if (s.t - it.born < read) return s
    const t = tplOf(it)
    s = revealFlag(s, it.uid, flagIds(t)[0])
    const right = rnd() < accuracy
    const trust = (t.truth === 'real') === right
    s = trust ? (t.channel === 'call' ? answer(s, it.uid) : act(s, it.uid)) : report(s, it.uid)
    busyUntil = s.t + 1
    return s
  }
}

function play(dayIdx: number, d: Difficulty, policy: (s: DayState) => DayState) {
  let s = startDay(dayIdx, d, 25000, 7)
  while (!s.over) s = tick(policy(s), 0.1, false)
  return summarizeDay(s)
}

describe('balance', () => {
  it('prints how believable players fare', () => {
    const rows: string[] = []
    for (const d of ['rookie', 'detective', 'cybercop'] as Difficulty[])
      for (const [label, read, acc] of [['careful', 3, 0.95], ['average', 4.5, 0.85], ['slow', 7, 0.8]] as const)
        for (let day = 0; day < DAYS.length; day++) {
          const r = play(day, d, human(read, acc, 99 + day))
          rows.push(`${d.padEnd(9)} ${label.padEnd(8)} day${day + 1}: taps=${r.panicTaps} peak=${r.peakPanic} fell=${r.scamsFellFor} missed=${r.realMissed} tasks=${r.tasksDone}/${r.tasksTotal} money=${r.moneyEnd} amma=${r.familyLoss}`)
        }
    console.log(rows.join('\n'))
    expect(rows.length).toBeGreaterThan(0)
  })
})
