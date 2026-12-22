import { ArrowRight, Home, ListOrdered, RotateCcw } from 'lucide-react'
import { CinematicVideo } from '../components/CinematicVideo'
import { CineButton, rupees } from '../components/ui'
import { MOMENTS } from '../data/assets'
import { ACHIEVEMENTS, DIFFICULTIES, ringsTonight } from '../data/meta'
import { NIGHTS, RANKS, rankOf } from '../data/nights'
import { RINGS } from '../data/rings'
import { isOpen, type Profile } from '../game/storage'
import { CITY_DIFF, cityReport, type WorldState } from '../world/rules'
import { JOBS } from '../world/story'
import { OPEN_CITY } from './Opening'

/** After the night: result, numbers and the real-life rules behind each scam. */
export function CityEnd({
  world,
  earned,
  profile,
  onPlay,
  onNights,
  onMenu,
}: {
  world: WorldState
  earned: string[]
  profile: Profile
  /** Starts a night at the same difficulty. */
  onPlay: (night: number) => void
  onNights: () => void
  onMenu: () => void
}) {
  const r = cityReport(world)
  const won = world.over === 'win'
  const mins = Math.floor(world.t / 60)
  const night = world.mode === 'story' ? NIGHTS[world.night] : null
  const next = night && isOpen(profile, world.night + 1) ? NIGHTS[world.night + 1] : undefined
  const last = !!night && world.night === NIGHTS.length - 1
  const rankBefore = rankOf(world.baseXp)
  const rank = rankOf(world.baseXp + world.xp)
  const jobs = JOBS.reduce((n, j) => n + Math.min(j.total, world[j.id].length), 0)
  const rows: [string, string, string?][] = [
    ['Rings offline', `${ringsTonight(world)}/${night ? night.rings.length : CITY_DIFF[world.difficulty].goal}`, 'text-cyan'],
    ['Scam calls cut', String(world.callsCut), 'text-safe'],
    ['Victims who paid', String(world.victimsLost), world.victimsLost ? 'text-alert' : 'text-safe'],
    ['Money saved', rupees(world.saved), 'text-safe'],
    ['City losses', rupees(world.stolen), world.stolen ? 'text-alert' : 'text-safe'],
    ['Side jobs', `${jobs}/${JOBS.reduce((n, j) => n + j.total, 0)}`],
    ['Caught by guards', String(world.caught), world.caught ? 'text-alert' : 'text-safe'],
    ['Phones and cameras', String(world.hackedCallers.length + world.hackedCams.length)],
    ['Time on the street', `${mins}m ${Math.floor(world.t % 60)}s`],
  ]
  // Lessons from calls you missed first, then from rings you took down.
  const lessons = [...new Set([...world.lessons, ...RINGS.filter((x) => (night ? night.rings : world.busted).includes(x.id) && world.busted.includes(x.id)).map((x) => x.lesson)])].slice(0, 5)
  return (
    <main className="relative min-h-dvh overflow-hidden">
      <div className="fixed inset-0">
        <CinematicVideo mode="loop" segment={won ? MOMENTS.goodFinale : MOMENTS.badFinale} dim={0.8} />
      </div>
      <div className="relative z-10 mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-white/75">
              {night ? `Night ${world.night + 1}, ${night.title}` : 'Open city'}, {DIFFICULTIES[world.difficulty].label}
            </p>
            <h1 className={`font-display text-6xl leading-none tracking-wide sm:text-7xl ${won ? 'text-white' : 'text-alert'}`}>{won && last ? 'The Phones Stop' : r.title}</h1>
            <p className="mt-3 max-w-xl text-white/80">{won && last ? 'Eight rings, five nights, one city that can answer its phone again. The Manager did not make his train.' : r.line}</p>
          </div>
          <div className="glass grid h-28 w-28 shrink-0 place-items-center rounded-2xl" aria-label={`Grade ${r.grade}`}>
            <span className={`font-display text-7xl leading-none ${won ? 'text-safe' : 'text-alert'}`}>{r.grade}</span>
          </div>
        </div>
        <dl className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {rows.map(([k, v, c]) => (
            <div key={k} className="glass rounded-xl p-3">
              <dt className="text-xs text-white/60">{k}</dt>
              <dd className={`font-mono text-xl ${c ?? ''}`}>{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-white/85">
          <b className="font-mono text-amber">+{world.xp} XP</b>{' '}
          {rank > rankBefore ? `You are now ${RANKS[rank].title}. ${RANKS[rank].perk}.` : RANKS[rank + 1] ? `${RANKS[rank].title}. ${RANKS[rank + 1].xp - world.baseXp - world.xp} XP to ${RANKS[rank + 1].title}.` : RANKS[rank].title}
        </p>
        {lessons.length > 0 && (
          <section className="glass mt-4 rounded-2xl p-4">
            <h2 className="font-display text-2xl tracking-wide">What beats these scams in real life</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-white/85">
              {lessons.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-white/70">
              In India, report cyber fraud right away: call <b className="text-white">1930</b> or visit <b className="text-white">cybercrime.gov.in</b>.
            </p>
          </section>
        )}
        <section className="mt-4">
          <h2 className="font-display text-2xl tracking-wide">
            Achievements {earned.length}/{ACHIEVEMENTS.length}
          </h2>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {ACHIEVEMENTS.map((a) => (
              <li key={a.id} className={`rounded-xl border p-3 text-sm ${earned.includes(a.id) ? 'border-amber/50 bg-amber/10' : 'border-white/10 text-white/45'}`}>
                <b>{a.title}</b>
                <span className="block text-xs">{a.desc}</span>
              </li>
            ))}
          </ul>
        </section>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          {won && next && (
            <CineButton variant="primary" onClick={() => onPlay(world.night + 1)} icon={<ArrowRight size={18} />}>
              Next night: {next.title}
            </CineButton>
          )}
          <CineButton variant={won && next ? 'ghost' : 'primary'} onClick={() => onPlay(night ? world.night : OPEN_CITY)} icon={<RotateCcw size={18} />}>
            {won ? 'Play it again' : 'Try again'}
          </CineButton>
          <CineButton onClick={onNights} icon={<ListOrdered size={18} />}>
            Nights
          </CineButton>
          <CineButton onClick={onMenu} icon={<Home size={18} />}>
            Main menu
          </CineButton>
        </div>
      </div>
    </main>
  )
}
