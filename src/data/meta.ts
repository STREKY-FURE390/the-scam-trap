import type { Difficulty } from '../game/types'

export interface DifficultyDef {
  label: string
  tag: string
  desc: string
  /** Multiplies how fast panic builds. */
  panicMult: number
  /** Multiplies the gap between random scams (bigger = calmer). */
  spawnMult: number
  /** Multiplies how long each card stays before timing out. */
  lifeMult: number
  /** Seconds a verification call takes. */
  verify: number
  /** Show the first clue of every card automatically. */
  hints: boolean
  scoreMult: number
}

export const DIFFICULTIES: Record<Difficulty, DifficultyDef> = {
  rookie: {
    label: 'Rookie',
    tag: 'Learn the ropes',
    desc: 'Slower phone, more time per message, and the first clue on every card is shown for you.',
    panicMult: 0.7,
    spawnMult: 1.4,
    lifeMult: 1.35,
    verify: 3,
    hints: true,
    scoreMult: 0.9,
  },
  detective: {
    label: 'Detective',
    tag: 'A normal day',
    desc: 'Real pace. No hints. Verifying a message takes 5 seconds while everything else keeps coming.',
    panicMult: 1,
    spawnMult: 1,
    lifeMult: 1,
    verify: 5,
    hints: false,
    scoreMult: 1,
  },
  cybercop: {
    label: 'Cyber Cop',
    tag: 'A bad day',
    desc: 'More scams, less time per message, panic builds 30% faster, and verifying takes 6 seconds.',
    panicMult: 1.3,
    spawnMult: 0.75,
    lifeMult: 0.85,
    verify: 6,
    hints: false,
    scoreMult: 1.25,
  },
}

export interface Ending {
  id: string
  title: string
  tone: 'good' | 'mixed' | 'bad'
  text: string
}

export const ENDINGS: Record<string, Ending> = {
  guardian: {
    id: 'guardian',
    title: 'The Cyber Guardian',
    tone: 'good',
    text: 'Three days, dozens of traps, and you didn’t fall for one. Your rent is paid, Amma is safe, and every scam you reported is one less for someone else.',
  },
  closecall: {
    id: 'closecall',
    title: 'The Close Call',
    tone: 'good',
    text: 'One or two got through, but you kept your head, kept your family safe and kept your life running. That’s what handling it looks like.',
  },
  overblocker: {
    id: 'overblocker',
    title: 'The Fortress',
    tone: 'mixed',
    text: 'Nobody scammed you, but you blocked your own bank, missed Amma and failed your own errands. Fear of scams also has a cost.',
  },
  burnout: {
    id: 'burnout',
    title: 'Signal Lost',
    tone: 'mixed',
    text: 'You survived, but panic made your choices for you. Scammers win on speed. Slowing down is the skill.',
  },
  hardlesson: {
    id: 'hardlesson',
    title: 'The Hard Lesson',
    tone: 'mixed',
    text: 'They took a real bite out of your savings. You know the patterns now. Report it to 1930 fast: quick reports can freeze stolen money.',
  },
  trapped: {
    id: 'trapped',
    title: 'The Scam Trap',
    tone: 'bad',
    text: 'One tap led to the next and the account is empty. It can happen to anyone in a rush. Play again and break the chain.',
  },
}

export interface Achievement {
  id: string
  title: string
  desc: string
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first_block', title: 'First Line of Defense', desc: 'Block and report your first scam.' },
  { id: 'eagle_eye', title: 'Eagle Eye', desc: 'Find every clue on a single scam before reporting it.' },
  { id: 'hang_up', title: 'Hang Up', desc: 'Answer a scam call, then hang up before they get anything.' },
  { id: 'verifier', title: 'Trust, but Verify', desc: 'Verify 3 messages through the official number.' },
  { id: 'zen', title: 'Ice in the Veins', desc: 'Finish a day without a single panic tap.' },
  { id: 'all_tasks', title: 'Life Goes On', desc: 'Finish every to-do on a day.' },
  { id: 'family_shield', title: 'Family Shield', desc: 'Get through Family Day without Amma losing a rupee.' },
  { id: 'flawless', title: 'Flawless', desc: 'Finish all three days without falling for a single scam.' },
  { id: 'cybercop', title: 'Cyber Cop', desc: 'Finish all three days on Cyber Cop.' },
  { id: 'first_trace', title: 'Signal Traced', desc: 'Breach a scam ring at night and take it offline.' },
  { id: 'network_down', title: 'Network Down', desc: 'Take down 5 scam rings in one run.' },
]

export const PLAYER = {
  name: 'Arjun Mehta',
  age: 24,
  city: 'Bengaluru',
  job: 'Customer-support executive',
  startMoney: 25000,
}
