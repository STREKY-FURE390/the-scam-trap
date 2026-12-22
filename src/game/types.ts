export type Difficulty = 'rookie' | 'detective' | 'cybercop'

/** Where a feed item arrives. */
export type Channel = 'sms' | 'whatsapp' | 'call' | 'upi' | 'link' | 'amma'

/**
 * One thing that lands on Arjun's phone. Body text can mark clues with
 * [[flagId|visible text]]; tapping that text reveals the clue.
 */
export interface FeedTemplate {
  id: string
  channel: Channel
  truth: 'real' | 'scam'
  sender: string
  senderNote: string
  preview: string
  body: string
  /** flagId → why it matters (red flag for scams, trust sign for real items). */
  flags: Record<string, string>
  /** Seconds it stays on screen before it times out. */
  life: number
  /** Doing what the message asks. */
  actLabel: string
  /** Refusing / blocking / reporting. */
  reportLabel: string
  /** Scam only: what trusting it costs. */
  loss?: number
  /** Real only: the to-do it completes. Ignoring or blocking it fails that task. */
  task?: string
  /** Urgent scams raise panic every second they sit on screen. */
  urgent?: boolean
  /** Calls: what the caller says once answered. */
  lines?: string[]
  /** Amma: if a scam is left unanswered, she pays this much. */
  familyLoss?: number
  /** One-line takeaway shown after it is resolved. */
  lesson: string
}

export interface DayTask {
  id: string
  label: string
  hint: string
}

export interface DayScript {
  id: string
  number: number
  title: string
  subtitle: string
  briefing: string
  /** In-game seconds the day lasts. */
  duration: number
  /** HUD clock, minutes after midnight. */
  clockStart: number
  clockEnd: number
  tasks: DayTask[]
  /** Fixed arrivals: second → template id. */
  script: { at: number; id: string }[]
  /** Random extra scams drawn from this pool. */
  fillers: string[]
  fillerEvery: [number, number]
  /** Mechanics introduced today, shown on the briefing card. */
  teaches: string[]
}

export type Verdict = 'good' | 'bad' | 'missed' | 'panic' | 'blocked-real' | 'expired'

export interface Resolution {
  uid: number
  tplId: string
  verdict: Verdict
  money: number
  familyLoss: number
  flagsFound: number
  at: number
  text: string
  hungUp?: boolean
}

export interface LiveItem {
  uid: number
  tplId: string
  born: number
  expires: number
  revealed: string[]
  verifyUntil: number | null
  verified: boolean
  answered: boolean
}

export interface SimEvent {
  id: number
  kind: 'good' | 'bad' | 'info' | 'panic' | 'arrive' | 'call' | 'clue'
  text: string
  money?: number
}

export interface DayState {
  dayIdx: number
  difficulty: Difficulty
  t: number
  money: number
  moneyStart: number
  panic: number
  items: LiveItem[]
  nextUid: number
  scriptIdx: number
  nextFillerAt: number
  seed: number
  log: Resolution[]
  tasksDone: string[]
  tasksFailed: string[]
  panicTaps: number
  verifies: number
  peakPanic: number
  events: SimEvent[]
  nextEventId: number
  over: null | 'time' | 'broke'
  /** Templates that never arrive because their ring was taken down. */
  offline: string[]
}

export interface DaySummary {
  dayIdx: number
  moneyStart: number
  moneyEnd: number
  scamsBlocked: number
  scamsFellFor: number
  realHandled: number
  realMissed: number
  tasksDone: number
  tasksTotal: number
  flagsFound: number
  panicTaps: number
  verifies: number
  peakPanic: number
  familyLoss: number
  hungUp: number
  /** Scams reported with every clue found. */
  perfectClues: number
  lessons: string[]
  score: number
  /** Score as a share of a perfect day, 0–1. */
  ratio: number
  broke: boolean
  /** Rings you got a lead on (a scam of theirs reported with a clue, or verified). */
  leads: string[]
}

export interface RunState {
  version: 2
  difficulty: Difficulty
  dayIdx: number
  money: number
  days: DaySummary[]
  finished: boolean
  savedAt: number
  /** Rings taken down at night. */
  busted?: string[]
  /** Leads lost on a failed breach. */
  burned?: string[]
  /** Nights already played (by day index). */
  nights?: number[]
}
