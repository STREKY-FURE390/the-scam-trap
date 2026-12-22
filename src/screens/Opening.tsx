import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, Lock, Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { sound } from '../audio/sound'
import { CityMap, type MapView } from '../components/CityMap'
import { rupees } from '../components/ui'
import { ACHIEVEMENTS, DIFFICULTIES } from '../data/meta'
import { NIGHTS, RANKS, rankOf } from '../data/nights'
import { isOpen, type CitySave, type Profile } from '../game/storage'
import type { Difficulty } from '../game/types'
import { useSettings } from '../settings'
import { placeAt } from '../world/places'

/** The stop after the last night: the city with no story in it. */
export const OPEN_CITY = NIGHTS.length

const OPEN = {
  title: 'Open city',
  weather: 'Clear night, all eight rings awake',
  story: 'No missions. Hunt the rings in any order, find their doors and shut as many as the night asks for.',
}

const viewOf = (stop: number | null, wide: boolean): MapView => {
  const anchor: [number, number] = wide ? [0.67, 0.5] : [0.5, 0.17]
  const n = stop === null ? undefined : NIGHTS[stop]
  if (!n) return { mood: stop === null ? 'dusk' : 'night', rings: [], at: { x: 0, z: 0 }, zoom: wide ? 0.8 : 0.52, anchor }
  // Centred between where you start and the doors you end up at.
  const spots = [placeAt(`corner:${n.start}`), ...n.rings.map((r) => placeAt(`door:${r}`))]
  const mid = (k: 'x' | 'z') => (Math.min(...spots.map((p) => p[k])) + Math.max(...spots.map((p) => p[k]))) / 2
  return { mood: n.mood, rings: n.rings, at: { x: mid('x'), z: mid('z') }, zoom: wide ? 1 : 0.66, anchor }
}

function useWide() {
  const q = '(min-width: 900px)'
  const [wide, setWide] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const m = window.matchMedia(q)
    const fn = () => setWide(m.matches)
    m.addEventListener('change', fn)
    return () => m.removeEventListener('change', fn)
  }, [])
  return wide
}

export function Opening({
  profile,
  save,
  achievements,
  first,
  onPlay,
  onContinue,
  onHowTo,
  onSettings,
  onCredits,
}: {
  profile: Profile
  save: CitySave | null
  achievements: string[]
  /** Which stop to show straight away, or null for the title. */
  first: number | null
  onPlay: (stop: number, d: Difficulty) => void
  onContinue: () => void
  onHowTo: () => void
  onSettings: () => void
  onCredits: () => void
}) {
  const { settings, reduced, update } = useSettings()
  const wide = useWide()
  const [stop, setStop] = useState<number | null>(first)
  const [difficulty, setDifficulty] = useState<Difficulty>(save?.world.difficulty ?? 'rookie')
  const [kept, setKept] = useState(0)
  const main = useRef<HTMLButtonElement>(null)
  const next = Math.max(0, NIGHTS.findIndex((_, i) => !profile.nights[i]))
  const finished = NIGHTS.every((_, i) => profile.nights[i])
  useEffect(() => main.current?.focus({ preventScroll: true }), [stop])
  useEffect(() => {
    if (stop === null) return
    const fn = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role=dialog]')) setStop(null)
    }
    window.addEventListener('keydown', fn)
    return () => window.removeEventListener('keydown', fn)
  }, [stop])

  const go = (n: number | null) => {
    sound.play('swipe')
    setStop(n)
  }
  const night = stop === null ? null : (NIGHTS[stop] ?? null)
  const open = stop === null || stop === OPEN_CITY || isOpen(profile, stop)
  const best = stop === null ? undefined : profile.nights[stop]
  const link = 'min-h-11 rounded px-1 text-[0.95rem] text-paper/80 underline-offset-4 hover:text-paper hover:underline'

  return (
    <main className="relative flex min-h-dvh flex-col overflow-hidden bg-dusk text-paper">
      <CityMap view={viewOf(stop, wide)} still={reduced} onCut={(n) => setKept((k) => k + n)} />
      {/* Darkens only the side with the words on it. */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,var(--color-dusk)_38%,rgb(16_22_58/0.72)_64%,transparent_84%)] min-[900px]:bg-[linear-gradient(to_right,var(--color-dusk)_16%,rgb(16_22_58/0.78)_36%,transparent_60%)]" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-44 bg-gradient-to-t from-dusk to-transparent min-[900px]:block" />

      <div className="pointer-events-none relative z-10 flex flex-1 flex-col justify-end px-5 pb-4 pt-[34dvh] min-[900px]:justify-center min-[900px]:px-[5vw] min-[900px]:py-6">
        <AnimatePresence mode="wait" initial={false}>
          {stop === null ? (
            <motion.section key="title" exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.22 }} className="pointer-events-auto w-full max-w-md">
              <h1 className="whitespace-nowrap font-display text-[clamp(4.4rem,min(11.5vw,20dvh),10.5rem)] leading-[0.82]">
                The Scam
                <br />
                Trap
              </h1>
              <p className="mt-4 max-w-sm text-lg leading-snug text-paper/90">
                {kept ? (
                  <>
                    You just kept <b className="text-sodium">{rupees(kept)}</b> out of their hands. The other rings are still calling.
                  </>
                ) : (
                  'Eight scam rings are calling this city tonight. Every red line is a live call. Click one to cut it.'
                )}
              </p>
              <div className="mt-7 flex flex-col items-start gap-3">
                {save ? (
                  <Main ref={main} onClick={onContinue}>
                    Continue {save.world.mode === 'story' ? NIGHTS[save.world.night].title : OPEN.title}
                  </Main>
                ) : (
                  <Main ref={main} onClick={() => go(finished ? OPEN_CITY : next)}>
                    {finished ? 'Play the open city' : `Play night ${next + 1}, ${NIGHTS[next].title}`}
                  </Main>
                )}
                {save && (
                  <button type="button" className={`${link} -my-1`} onClick={() => go(next)}>
                    Choose another night
                  </button>
                )}
              </div>
              <nav aria-label="More" className="mt-3 flex flex-wrap gap-x-5">
                <button type="button" className={link} onClick={onHowTo}>
                  How to play
                </button>
                <button type="button" className={link} onClick={onSettings}>
                  Settings
                </button>
                <button type="button" className={link} onClick={onCredits}>
                  Credits
                </button>
              </nav>
              <p className="mt-4 text-sm text-paper/70">
                {RANKS[rankOf(profile.xp)].title}, {profile.xp} XP. {achievements.length} of {ACHIEVEMENTS.length} achievements.
              </p>
              {reduced && settings.reducedMotion === 'system' && (
                <p className="mt-4 max-w-sm rounded-md bg-paper/10 p-3 text-sm leading-snug text-paper/90">
                  Your computer asks for less motion, so rain, lightning and camera moves are off.{' '}
                  <button type="button" className="font-semibold text-sodium underline underline-offset-4" onClick={() => update({ reducedMotion: 'off' })}>
                    Turn them on
                  </button>
                </p>
              )}
            </motion.section>
          ) : (
            <motion.section key={stop} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.22 }} className="pointer-events-auto w-full max-w-md">
              <button type="button" className={`${link} -ml-1 inline-flex items-center gap-1.5`} onClick={() => go(null)}>
                <ArrowLeft size={18} aria-hidden /> Title
              </button>
              <h1 className="mt-1 font-display text-[clamp(3.4rem,min(7vw,12dvh),6rem)] leading-[0.86]">{night?.title ?? OPEN.title}</h1>
              <p className="mt-2 text-sodium">{night?.weather ?? OPEN.weather}</p>
              <p className="mt-2 text-base leading-snug text-paper/90">{night?.story ?? OPEN.story}</p>
              {night && (
                <ol className="mt-4 space-y-1.5">
                  {night.missions.map((m, i) => (
                    <li key={m.title} className="flex gap-3 text-[0.95rem] leading-snug">
                      <span className="w-4 shrink-0 text-right tabular-nums text-paper/60">{i + 1}</span>
                      <span>
                        <b className="font-semibold">{m.title}.</b> <span className="hidden text-paper/75 min-[900px]:inline">{m.brief}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
              {open ? (
                <>
                  <fieldset className="mt-5">
                    <legend className="sr-only">Difficulty</legend>
                    <div className="flex rounded-md bg-paper/12 p-1">
                      {(Object.keys(DIFFICULTIES) as Difficulty[]).map((d) => (
                        <label key={d} className={`flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded text-[0.95rem] has-focus-visible:outline-2 has-focus-visible:outline-cyan ${difficulty === d ? 'bg-paper font-semibold text-dusk' : 'text-paper/85 hover:bg-paper/10'}`}>
                          <input type="radio" name="difficulty" className="sr-only" checked={difficulty === d} onChange={() => setDifficulty(d)} />
                          {DIFFICULTIES[d].label}
                        </label>
                      ))}
                    </div>
                    <p className="mt-2 text-sm leading-snug text-paper/75">{night ? DIFFICULTIES[difficulty].story : DIFFICULTIES[difficulty].desc}</p>
                  </fieldset>
                  <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
                    <Main ref={main} onClick={() => onPlay(stop, difficulty)}>
                      {best ? 'Play it again' : night ? 'Start the night' : 'Enter the city'}
                    </Main>
                    {best && (
                      <span className="text-sm text-paper/80">
                        Best grade {best.grade}, {DIFFICULTIES[best.difficulty].label}
                      </span>
                    )}
                  </div>
                  {save && <p className="mt-3 text-sm text-paper/75">This replaces your saved night.</p>}
                </>
              ) : (
                <p className="mt-5 flex items-start gap-2.5 rounded-md bg-paper/10 p-3 text-[0.95rem] leading-snug">
                  <Lock size={18} className="mt-0.5 shrink-0 text-sodium" aria-hidden />
                  <span>
                    Opens when you finish {NIGHTS[stop - 1].title}.{' '}
                    <button type="button" className="font-semibold text-sodium underline underline-offset-4" onClick={() => go(next)}>
                      Go to night {next + 1}
                    </button>
                  </span>
                </p>
              )}
            </motion.section>
          )}
        </AnimatePresence>
      </div>

      <Line profile={profile} stop={stop} next={next} onPick={go} />
      <p className="relative z-10 px-5 pb-3 text-sm text-paper/60 min-[900px]:px-[5vw]">A made-up city. No real banks, and nothing about you is collected.</p>
    </main>
  )
}

/** The main thing to press on each screen. */
function Main({ ref, children, onClick }: { ref: React.Ref<HTMLButtonElement>; children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      ref={ref}
      type="button"
      onMouseEnter={() => sound.play('hover')}
      onClick={() => {
        sound.play('click')
        onClick()
      }}
      className="inline-flex min-h-13 items-center gap-3 rounded-md bg-sodium px-6 text-lg font-semibold text-dusk transition-colors hover:bg-paper active:translate-y-px"
    >
      <Play size={19} className="fill-dusk" aria-hidden />
      {children}
    </button>
  )
}

/** The metro line: one station per night, and the open city at the end of it. */
function Line({ profile, stop, next, onPick }: { profile: Profile; stop: number | null; next: number; onPick: (n: number) => void }) {
  const names = [...NIGHTS.map((n) => n.title), OPEN.title]
  const done = NIGHTS.filter((_, i) => profile.nights[i]).length
  return (
    <nav aria-label="Nights" className="relative z-10 overflow-x-auto px-3 pb-2 no-scrollbar min-[900px]:px-[calc(5vw-1.5rem)]">
      <ol className="relative flex min-w-[38rem]">
        {names.map((name, i) => {
          const isDone = !!profile.nights[i]
          const free = i === OPEN_CITY || isOpen(profile, i)
          const on = stop === i || (stop === null && i === next && !isDone)
          return (
            <li key={name} className="relative flex-1">
              {i > 0 && <span className={`absolute right-[calc(100%-1.6rem)] top-[1.05rem] h-1.5 w-[calc(100%-0.4rem)] ${i <= done ? 'bg-sodium' : i === OPEN_CITY ? 'border-t-[3px] border-dotted border-paper/50' : 'bg-paper/30'}`} aria-hidden />}
              <button type="button" onClick={() => onPick(i)} aria-current={stop === i ? 'true' : undefined} className="group relative flex w-full flex-col items-start rounded-md px-3 pb-1.5 pt-2 text-left">
                <span className={`grid h-6 w-6 place-items-center rounded-full border-4 transition-transform group-hover:scale-110 ${isDone ? 'border-sodium bg-sodium' : free ? 'border-sodium bg-dusk' : 'border-paper/45 bg-dusk'} ${on ? 'ring-4 ring-paper/35' : ''}`}>{!free && <Lock size={10} className="text-paper/80" aria-label="Locked" />}</span>
                <span className={`mt-1.5 whitespace-nowrap text-[0.95rem] leading-tight ${stop === i ? 'font-semibold text-paper' : 'text-paper/80 group-hover:text-paper'}`}>{name}</span>
                <span className="text-sm leading-tight text-paper/60">{isDone ? `Grade ${profile.nights[i].grade}` : i === OPEN_CITY ? 'Free play' : `Night ${i + 1}`}</span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
