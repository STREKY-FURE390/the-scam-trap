import { AnimatePresence, motion } from 'framer-motion'
import { Car, Crosshair, Eye, EyeOff, Hand, Map as MapIcon, Navigation2, Pause, PhoneOff, Timer, Volume2, VolumeX, Zap } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { sound } from '../audio/sound'
import { BreachPuzzle } from '../components/BreachPuzzle'
import { IconButton, rupees } from '../components/ui'
import { NIGHTS, RANKS } from '../data/nights'
import { RINGS } from '../data/rings'
import { writeSave } from '../game/storage'
import { useSettings } from '../settings'
import { HALF } from '../world/city'
import { CityGame, type Hud, type Target, type TargetKind } from '../world/engine'
import { MOODS } from '../world/moods'
import { CITY_DIFF, perksOf, type CityEvent, type WorldState } from '../world/rules'
import { JOBS, currentStep } from '../world/story'

const TONE = { alert: 'text-alert', cyan: 'text-cyan', safe: 'text-safe', amber: 'text-amber', plain: 'text-white/60' }
const EDGE = { alert: 'border-alert/70', cyan: 'border-cyan/70', safe: 'border-safe/60', amber: 'border-amber/70', plain: 'border-white/20' }
const TOUCH = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

const HACKS: Partial<Record<TargetKind, { title: string; hint: string }>> = {
  victim: { title: 'Cut the call', hint: 'Rotate the nodes to run a signal from you (left) to the scammer’s line (right).' },
  caller: { title: 'Clone the phone', hint: 'Rotate the nodes to run a signal from you (left) to their phone (right).' },
  hideout: { title: 'Breach the server', hint: 'Rotate the nodes to run a signal from you (left) to their server (right).' },
}

export default function OpenCity({
  world,
  resume,
  paused,
  onPause,
  onProgress,
  onEnd,
}: {
  /** The night to play: new, or picked up from a save. */
  world: WorldState
  /** Where you were standing, when picking up a save. */
  resume: { x: number; z: number } | null
  paused: boolean
  onPause: () => void
  onProgress: (w: WorldState) => void
  onEnd: (w: WorldState) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const mini = useRef<HTMLCanvasElement>(null)
  const game = useRef<CityGame | null>(null)
  const [hud, setHud] = useState<Hud | null>(null)
  const [hack, setHack] = useState<Target | null>(null)
  const [bigMap, setBigMap] = useState(false)
  const [locked, setLocked] = useState(false)
  const [failed, setFailed] = useState(false)
  const [toasts, setToasts] = useState<CityEvent[]>([])
  const { settings, update, reduced } = useSettings()
  const frozen = paused || !!hack || bigMap

  const [ready, setReady] = useState(false)

  // Refs so the long-lived listeners always see current values.
  const live = useRef({ frozen, hack, paused, bigMap, onPause, onProgress, onEnd })
  live.current = { frozen, hack, paused, bigMap, onPause, onProgress, onEnd }

  useEffect(() => {
    const cv = canvas.current!
    let g: CityGame
    let lastSave = 0
    let lastEvent = world.events.at(-1)?.id ?? 0
    let ended = false
    const timers: number[] = []
    try {
      g = new CityGame(
        cv,
        world,
        (h) => {
          setHud(h)
          const fresh = h.world.events.filter((e) => e.id > lastEvent)
          if (fresh.length) {
            lastEvent = fresh[fresh.length - 1].id
            setToasts((t) => [...t, ...fresh].slice(TOUCH ? -1 : -3))
            fresh.forEach((e) => {
              sound.play(e.tone === 'good' ? 'success' : e.tone === 'bad' ? 'fail' : 'notify')
              timers.push(window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== e.id)), 6500))
            })
            live.current.onProgress(h.world)
          }
          if (h.world.over) {
            if (ended) return
            ended = true
            timers.push(window.setTimeout(() => live.current.onEnd(h.world), 2600))
          } else if (fresh.length || h.world.t - lastSave > 5) {
            lastSave = h.world.t
            writeSave(g.snapshot())
          }
        },
        { reducedMotion: reduced, quality: settings.graphics, resume: resume ?? undefined, onReady: () => setReady(true), onSound: (n) => sound.play(n) },
      )
    } catch {
      setFailed(true)
      return
    }
    game.current = g
    if (import.meta.env.DEV) (window as unknown as { __city: CityGame }).__city = g
    g.pushHud()
    const onResize = () => g.resize()
    window.addEventListener('resize', onResize)
    return () => {
      timers.forEach(clearTimeout)
      window.removeEventListener('resize', onResize)
      if (document.pointerLockElement === cv) document.exitPointerLock()
      g.dispose()
      sound.setEngine(null)
      sound.setRain(0)
      game.current = null
    }
    // The city is built once per mount; App remounts it for a new night.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const g = game.current
    if (!g) return
    g.paused = frozen
    sound.setRain(frozen ? 0 : MOODS[world.mode === 'story' ? NIGHTS[world.night].mood : 'night'].rain)
    if (frozen) {
      sound.setEngine(null)
      if (!g.world.over) writeSave(g.snapshot())
      g.releaseKeys()
      if (document.pointerLockElement) document.exitPointerLock()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frozen])

  // Engine note while driving.
  useEffect(() => {
    if (hud && !frozen) sound.setEngine(hud.driving ? hud.kmh / 3.6 : null)
  }, [hud, frozen])

  // A title card whenever a new mission starts.
  const [card, setCard] = useState<number | null>(null)
  const mission = hud?.world.story?.mission ?? null
  useEffect(() => {
    if (mission === null || !ready) return
    setCard(mission)
    const id = window.setTimeout(() => setCard(null), 6000)
    return () => clearTimeout(id)
  }, [mission, ready])

  const applied = useRef(settings.graphics)
  useEffect(() => {
    if (applied.current === settings.graphics) return
    applied.current = settings.graphics
    game.current?.setQuality(settings.graphics)
  }, [settings.graphics])

  const lock = () => {
    if (TOUCH || live.current.frozen) return
    // Browsers refuse a re-lock right after Esc; dragging still looks around.
    try {
      const p = canvas.current?.requestPointerLock() as unknown as Promise<void> | undefined
      p?.catch?.(() => {})
    } catch {
      /* not supported */
    }
  }

  const interact = useCallback(() => {
    const g = game.current
    const t = g?.getTarget()
    if (!g || !t?.action || live.current.frozen || g.world.over) return
    if (HACKS[t.kind]) {
      sound.play('warning')
      setHack(t)
      return
    }
    if (g.use(t) && t.kind === 'camera') sound.play('clue')
  }, [])

  const car = useCallback(() => {
    const g = game.current
    if (!g || live.current.frozen) return
    sound.play('whoosh')
    g.toggleCar()
    g.pushHud()
  }, [])

  // Keyboard and mouse.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const { hack, paused, frozen, bigMap } = live.current
      if (hack || paused) return
      if (e.code === 'Tab') {
        e.preventDefault()
        if (!e.repeat) setBigMap((b) => !b)
        return
      }
      if (e.code === 'Escape') {
        if (bigMap) setBigMap(false)
        else live.current.onPause()
        return
      }
      if (frozen) return
      if (/^(Arrow|Space)/.test(e.code)) e.preventDefault()
      if (game.current?.sweeping && !e.repeat) game.current.skipSweep()
      if (e.code === 'KeyF' && !e.repeat) interact()
      else if (e.code === 'KeyE' && !e.repeat) car()
      else game.current?.key(e.code, true)
    }
    const up = (e: KeyboardEvent) => game.current?.key(e.code, false)
    const move = (e: MouseEvent) => {
      if (live.current.frozen) return
      if (document.pointerLockElement === canvas.current) game.current?.look(e.movementX, e.movementY)
    }
    const lockChange = () => {
      const on = document.pointerLockElement === canvas.current
      setLocked(on)
      // Esc releases the mouse: treat that as pause.
      if (!on && !live.current.frozen && !game.current?.world.over) live.current.onPause()
    }
    const away = () => {
      game.current?.releaseKeys()
      if (document.hidden && !live.current.frozen) live.current.onPause()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('mousemove', move)
    window.addEventListener('blur', away)
    document.addEventListener('visibilitychange', away)
    document.addEventListener('pointerlockchange', lockChange)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('mousemove', move)
      window.removeEventListener('blur', away)
      document.removeEventListener('visibilitychange', away)
      document.removeEventListener('pointerlockchange', lockChange)
    }
  }, [interact, car])

  // Drag to look: touch screens, and desktops where the mouse is not captured.
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const dragMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId || document.pointerLockElement) return
    const k = TOUCH ? 2.2 : 1.4
    game.current?.look((e.clientX - d.x) * k, (e.clientY - d.y) * k)
    drag.current = { id: d.id, x: e.clientX, y: e.clientY }
  }

  useEffect(() => {
    const ctx = mini.current?.getContext('2d')
    if (ctx && hud) game.current?.drawMap(ctx, 360, 75)
  }, [hud])

  if (failed)
    return (
      <main className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="glass max-w-md rounded-2xl p-6">
          <h1 className="font-display text-3xl">3D graphics are unavailable</h1>
          <p className="mt-2 text-white/70">This game needs WebGL. Turn on hardware acceleration in your browser settings, or try another browser, then reload.</p>
        </div>
      </main>
    )

  const D = CITY_DIFF[world.difficulty]
  const w = hud?.world
  const perks = perksOf(w ?? world)
  const now = w ? currentStep(w) : null
  const target = hud?.target
  const open = w ? RINGS.filter((r) => w.revealedHideouts.includes(r.id) && !w.busted.includes(r.id)) : []
  const objective = !w
    ? ''
    : now
      ? now.step.text
      : hud.victims.length
        ? 'Someone is being scammed. Follow the red beam and cut the call.'
        : open.length
          ? `Go to the cyan beam and breach ${open[0].name}.`
          : 'Find scam callers. Hack street cameras to spot them, then clone their phones.'
  const kind = now?.step.do
  const meter = !w?.story || !kind ? null : kind === 'tail' ? { label: 'Suspicion', tone: 'bg-alert' } : kind === 'chase' ? { label: 'Engine jam', tone: 'bg-cyan' } : kind === 'escape' ? { label: 'Losing them', tone: 'bg-safe' } : null

  return (
    <main className="relative h-dvh select-none overflow-hidden bg-[#0a0f1c]" aria-label="Open city">
      <canvas
        ref={canvas}
        className="absolute inset-0 h-full w-full touch-none"
        onClick={lock}
        onPointerDown={(e) => {
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
          game.current?.skipSweep()
        }}
        onPointerMove={dragMove}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      />

      {/* Covers the canvas while the city's shaders compile */}
      <div className={`absolute inset-0 z-[60] grid place-items-center bg-[#070a12] transition-opacity duration-700 ${ready ? 'pointer-events-none opacity-0' : ''}`} aria-hidden={ready}>
        {!ready && (
          <div role="status" className="w-64 text-center">
            <p className="font-display text-3xl">Entering the city</p>
            <div className="mt-4 h-1 overflow-hidden rounded bg-white/10">
              <div className="h-full w-1/3 animate-[slide_1.1s_ease-in-out_infinite] rounded bg-cyan" />
            </div>
          </div>
        )}
      </div>

      {/* Lens shading */}
      <div className="pointer-events-none absolute inset-0 z-[5]" style={{ background: 'radial-gradient(ellipse at center, transparent 55%, rgba(4,6,14,0.5) 100%)' }} aria-hidden />

      {hud && w && (
        <div className="pointer-events-none absolute inset-0 z-10 p-3 sm:p-5">
          {/* Objective and live calls */}
          <div className="absolute left-3 top-3 w-[min(20rem,calc(100vw-12.5rem))] [@media(max-height:500px)]:w-56 sm:left-5 sm:top-5">
            <div className="glass-strong rounded-xl p-3">
              {now ? (
                <div className="flex items-baseline justify-between gap-3">
                  <p className="font-display text-xl leading-none tracking-wide text-amber">{now.mission.title}</p>
                  <p className="shrink-0 text-xs text-white/60">
                    {w.story!.mission + 1} of {now.night.missions.length}
                  </p>
                </div>
              ) : (
                <p className="text-sm font-semibold text-cyan">
                  {w.busted.length} of {D.goal} rings offline
                </p>
              )}
              <p className={`mt-1 text-sm leading-snug ${hud.victims.length ? '[@media(max-height:500px)]:hidden' : ''}`}>{objective}</p>
              {now && now.need > 1 && (
                <div className="mt-2 flex gap-1" role="img" aria-label={`${w.story!.count} of ${now.need} done`}>
                  {Array.from({ length: now.need }, (_, i) => (
                    <span key={i} className={`h-1.5 flex-1 rounded-sm ${i < w.story!.count ? 'bg-amber' : 'bg-white/20'}`} />
                  ))}
                </div>
              )}
              {hud.timeLeft !== null && (
                <p className={`mt-2 flex items-center gap-1.5 font-mono text-sm ${hud.timeLeft < 20 ? 'text-alert' : 'text-white/85'}`}>
                  <Timer size={15} aria-hidden /> {Math.floor(hud.timeLeft / 60)}:{String(Math.floor(hud.timeLeft % 60)).padStart(2, '0')}
                </p>
              )}
              {meter && (
                <div className="mt-2">
                  <div className="flex justify-between text-xs text-white/70">
                    <span>{meter.label}</span>
                    {hud.tail && <span className={hud.tail.looking || hud.tail.dist < 9 ? 'font-semibold text-alert' : hud.tail.dist > 40 ? 'font-semibold text-amber' : ''}>{hud.tail.looking ? 'He is looking back' : hud.tail.dist < 9 ? 'Too close' : hud.tail.dist > 40 ? 'Losing him' : `${Math.round(hud.tail.dist)} m behind`}</span>}
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-sm bg-white/15">
                    <div className={`h-full ${meter.tone}`} style={{ width: `${Math.min(100, w.story!.meter * 100)}%` }} />
                  </div>
                </div>
              )}
              {now?.step.guards && kind !== 'escape' && (
                <p className={`mt-2 flex items-center gap-1.5 text-xs font-semibold ${hud.hunted ? 'text-alert' : 'text-safe'}`}>
                  {hud.hunted ? <Eye size={15} aria-hidden /> : <EyeOff size={15} aria-hidden />} {hud.hunted ? 'Guards have seen you. Run!' : 'Guards have not seen you'}
                </p>
              )}
              {!now && Object.keys(w.leads).length > 0 && D.leadsNeeded > 1 && (
                <p className="mt-2 font-mono text-[11px] text-white/60">
                  {RINGS.filter((r) => w.leads[r.id] && !w.revealedHideouts.includes(r.id) && !w.busted.includes(r.id))
                    .map((r) => `${r.codename} ${w.leads[r.id]}/${D.leadsNeeded} leads`)
                    .join(' · ')}
                </p>
              )}
            </div>
            <AnimatePresence>
              {hud.victims.map((v) => (
                <motion.div key={v.id} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="mt-2 rounded-xl border border-alert/50 bg-[#1a0a10]/90 p-2.5">
                  <div className="flex items-center gap-2 text-sm">
                    {v.face && <img src={v.face} alt="" className="-my-0.5 h-8 w-8 shrink-0 rounded-md border border-alert/60 object-cover" />}
                    <Navigation2 size={18} className="shrink-0 fill-alert text-alert" style={{ transform: `rotate(${v.bearing}deg)` }} />
                    <b className="flex-1 truncate">{v.name}</b>
                    <span className="font-mono text-xs">{Math.round(v.dist)} m</span>
                  </div>
                  <div className="mt-1 flex justify-between font-mono text-[11px] text-white/70">
                    <span>{rupees(v.amount)} at risk</span>
                    <span className={v.left < 12 ? 'text-alert' : ''}>{Math.ceil(v.left)}s</span>
                  </div>
                  <div className="mt-1 h-1 overflow-hidden rounded bg-white/15">
                    <div className="h-full bg-alert" style={{ width: `${(v.left / v.total) * 100}%` }} />
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          {/* City losses and buttons */}
          <div className="absolute right-3 top-3 flex flex-col items-end gap-2 sm:right-5 sm:top-5">
            <div className="pointer-events-auto flex gap-1.5">
              <IconButton label="Open map" onClick={() => setBigMap(true)}>
                <MapIcon size={18} />
              </IconButton>
              <IconButton label={settings.muted ? 'Unmute' : 'Mute'} onClick={() => update({ muted: !settings.muted })}>
                {settings.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </IconButton>
              <IconButton label="Pause" onClick={onPause}>
                <Pause size={18} />
              </IconButton>
            </div>
            <div className="glass-strong w-40 rounded-xl p-2.5 sm:w-56">
              <div className="flex justify-between gap-2 text-xs">
                <span className="text-white/65">City losses</span>
                <span className="font-mono text-alert">{rupees(w.stolen)}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded bg-white/15" role="meter" aria-label="City losses" aria-valuemin={0} aria-valuemax={D.lossLimit} aria-valuenow={w.stolen}>
                <div className="h-full bg-alert transition-[width]" style={{ width: `${Math.min(100, (w.stolen / D.lossLimit) * 100)}%` }} />
              </div>
              <div className="mt-1 flex justify-between gap-2 text-xs">
                <span className="text-white/65">Saved</span>
                <span className="font-mono text-safe">{rupees(w.saved)}</span>
              </div>
            </div>
            {/* Phone battery and rank */}
            <div className="glass-strong w-40 rounded-xl p-2.5 text-xs sm:w-56">
              <div className="flex items-center justify-between gap-2">
                <span className="text-white/65">Phone</span>
                <span className="flex gap-0.5" role="meter" aria-label="Phone battery" aria-valuemin={0} aria-valuemax={perks.battery} aria-valuenow={Math.floor(w.battery)}>
                  {Array.from({ length: perks.battery }, (_, i) => (
                    <span key={i} className="h-3 w-3.5 overflow-hidden rounded-[3px] bg-white/15 sm:w-5">
                      <span className={`block h-full ${w.battery < 1 ? 'bg-alert' : 'bg-safe'}`} style={{ width: `${Math.max(0, Math.min(1, w.battery - i)) * 100}%`, opacity: w.battery - i >= 1 ? 1 : 0.45 }} />
                    </span>
                  ))}
                </span>
              </div>
              <div className="mt-1.5 flex justify-between gap-2">
                <span className="truncate text-white/65">{RANKS[perks.rank].title}</span>
                <span className="whitespace-nowrap font-mono text-amber">{w.baseXp + w.xp} XP</span>
              </div>
            </div>
            <div className="flex w-[min(20rem,46vw)] flex-col items-end gap-2 [@media(max-height:500px)]:hidden" aria-live="polite">
              <AnimatePresence>
                {toasts.map((e) => (
                  <motion.div key={e.id} layout initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className={`w-full rounded-xl border bg-[#0c0e12]/90 p-2.5 text-sm ${e.tone === 'good' ? 'border-safe/50' : e.tone === 'bad' ? 'border-alert/60' : 'border-amber/50'}`}>
                    <b className={e.tone === 'good' ? 'text-safe' : e.tone === 'bad' ? 'text-alert' : 'text-amber'}>{e.title}</b>
                    {e.body && <p className="mt-0.5 hidden text-xs leading-snug text-white/75 sm:block">{e.body}</p>}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>

          {/* Where to go */}
          {hud.goal && !frozen && !(target?.action && hud.goal.dist < 7) && (
            <div
              // Kept clear of the panels in the top corners, which fill the whole width on a phone.
              className={`absolute -translate-x-1/2 -translate-y-1/2 text-center [--floor:14rem] ${hud.goal.sx < 0.27 ? 'lg:[--floor:11rem]' : hud.goal.sx > 0.75 ? 'lg:[--floor:14rem]' : 'lg:[--floor:2.5rem]'}`}
              style={{ left: `${hud.goal.sx * 100}%`, top: `max(${hud.goal.sy * 100}%, var(--floor))` }}
            >
              {hud.goal.arrow === null ? (
                <svg width="26" height="26" viewBox="0 0 26 26" className="mx-auto drop-shadow-[0_0_6px_rgba(0,0,0,0.9)]" aria-hidden>
                  <path d="M13 3 23 13 13 23 3 13Z" fill="rgba(0,0,0,0.35)" stroke={hud.victims.length && (!kind || kind === 'cut') ? '#ff2e4d' : '#ffb547'} strokeWidth="3" />
                </svg>
              ) : (
                <Navigation2 size={26} className="mx-auto fill-amber text-amber drop-shadow-[0_0_6px_rgba(0,0,0,0.9)]" style={{ transform: `rotate(${hud.goal.arrow}deg)` }} aria-hidden />
              )}
              <span className="rounded bg-black/60 px-1.5 font-mono text-xs">{Math.round(hud.goal.dist)} m</span>
            </div>
          )}

          {/* Mission title card */}
          <AnimatePresence>
            {card !== null && now && !frozen && (
              <motion.div initial={{ opacity: 0, x: -40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.45 }} className="absolute left-1/2 top-[27%] w-[min(34rem,88vw)] lg:top-[12%] [@media(max-height:500px)]:top-[8%] -translate-x-1/2 text-center" role="status">
                {card === 0 && <p className="text-sm text-white/85 drop-shadow-[0_1px_4px_#000]">{now.night.weather}</p>}
                <p className="font-display text-5xl leading-none tracking-wide text-[#fff1dc] drop-shadow-[0_2px_10px_#000] sm:text-7xl">{now.mission.title}</p>
                <p className="mt-2 text-base leading-snug text-white drop-shadow-[0_1px_5px_#000] [@media(max-height:500px)]:text-sm">{now.mission.brief}</p>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Being hunted: the edges of the view close in */}
          {hud.hunted && <div className="absolute inset-0 -z-10" style={{ background: 'radial-gradient(ellipse at center, transparent 52%, rgba(255,46,77,0.28) 100%)' }} aria-hidden />}

          {/* Aim dot */}
          {!hud.driving && <div className={`absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${target?.action ? 'bg-cyan shadow-[0_0_10px_#36e2ff]' : 'bg-white/80'}`} />}

          {/* Scan card */}
          {target && !frozen && !(card !== null && !target.action) && (
            <div
              className={`absolute rounded-xl border bg-[#0c0e12]/90 p-3 ${TOUCH ? 'w-52' : 'w-60'} ${EDGE[target.tone]}`}
              // On touch the card docks above the action button, clear of the thumbs.
              style={
                TOUCH
                  ? { right: '1.25rem', bottom: hud.nearCar || hud.driving ? '11.25rem' : '6.5rem' }
                  : { left: `clamp(0.75rem, ${target.sx * 100}% + 1.5rem + ${Math.round((target.face || target.kind === 'guard' || target.kind === 'actor' ? 420 : target.dist < 9 ? 900 : 0) / (target.dist + 3)) / 10}vh, 100% - 15.75rem)`, top: `clamp(min(${11 + toasts.length * 6}rem, 100% - 16rem), ${target.sy * 100}% - 2rem, 100% - 15rem)` }
              }
            >
              <div className="flex gap-2.5">
                {target.face && (
                  <div className="relative h-16 w-16 shrink-0 [@media(max-height:500px)]:h-11 [@media(max-height:500px)]:w-11 overflow-hidden rounded-lg border border-white/25">
                    <img src={target.face} alt="" className="h-full w-full object-cover" />
                    <span className={`absolute inset-1 border-x border-current opacity-50 ${TONE[target.tone]}`} aria-hidden />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <b className={target.face ? 'leading-tight' : 'truncate'}>{target.title}</b>
                    <span className="whitespace-nowrap font-mono text-[11px] text-white/50">{Math.round(target.dist)} m</span>
                  </div>
                  <p className="text-xs text-white/60">{target.sub}</p>
                </div>
              </div>
              <p className={`mt-1 text-xs leading-snug text-white/80 ${TOUCH ? '[@media(max-height:500px)]:hidden' : ''}`}>{target.fact}</p>
              <p className={`mt-1.5 text-xs font-semibold ${TONE[target.tone]}`}>{target.status}</p>
              {target.action && !TOUCH && (
                <p className="mt-2 flex items-center gap-2 text-sm">
                  <kbd className="rounded bg-white px-1.5 font-mono font-bold text-black">F</kbd> {target.action}
                </p>
              )}
            </div>
          )}

          {/* Minimap */}
          <canvas ref={mini} width={360} height={360} className={`absolute left-3 rounded-full border-2 border-white/20 sm:left-5 ${TOUCH ? 'bottom-44 h-28 w-28 [@media(max-height:500px)]:bottom-5 [@media(max-height:500px)]:left-44' : 'bottom-5 h-44 w-44 [@media(max-height:560px)]:h-28 [@media(max-height:560px)]:w-28'}`} aria-label="Minimap" />

          {/* Bottom prompts */}
          <div className="absolute bottom-5 left-1/2 flex -translate-x-1/2 flex-col items-center gap-2 text-center">
            {hud.driving && (
              <p className="font-display text-5xl leading-none tracking-wide">
                {hud.kmh} <span className="text-xl text-white/60">km/h</span>
              </p>
            )}
            {!TOUCH && (hud.nearCar || hud.driving) && (
              <p className="glass-strong flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm">
                <kbd className="rounded bg-white px-1.5 font-mono font-bold text-black">E</kbd> {hud.driving ? 'Get out' : 'Drive this car'}
              </p>
            )}
            {!TOUCH && !locked && !frozen && <p className="rounded-lg bg-black/60 px-3 py-1 text-xs text-white/80">Click the city to look around with the mouse</p>}
          </div>
          {!TOUCH && (
            <p className="absolute bottom-5 right-5 hidden max-w-60 text-right font-mono text-[11px] leading-relaxed text-white/60 md:block">
              WASD move · Shift run · Mouse look
              <br />F use · E car · Tab map and side jobs
              <br />Esc pause
            </p>
          )}
          {TOUCH && <TouchPad game={game} action={target?.action ?? null} nearCar={hud.nearCar} driving={hud.driving} onHack={interact} onCar={car} />}
        </div>
      )}

      {w?.over && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 z-30 grid place-items-center bg-black/60" role="status">
          <p className={`font-display text-6xl tracking-wide sm:text-8xl ${w.over === 'win' ? 'text-safe' : 'text-alert'}`}>{w.over === 'win' ? (w.mode === 'story' ? `${NIGHTS[w.night].title}: done` : 'Rings offline') : 'Too much lost'}</p>
        </motion.div>
      )}
      {bigMap && w && <BigMap game={game} w={w} onClose={() => setBigMap(false)} />}
      <AnimatePresence>
        {hack && HACKS[hack.kind] && !paused && (
          <BreachPuzzle
            key={hack.key}
            label={RINGS.find((r) => r.id === hack.ringId && (hack.kind === 'hideout'))?.codename ?? hack.title}
            {...HACKS[hack.kind]!}
            size={Math.max(3, (hack.kind === 'hideout' ? D.breach : D.quick).size - perks.size)}
            seconds={(hack.kind === 'hideout' ? D.breach : D.quick).seconds + perks.seconds}
            onResult={(ok) => {
              game.current?.finishHack(hack, ok)
              setHack(null)
            }}
          />
        )}
      </AnimatePresence>
    </main>
  )
}

function BigMap({ game, w, onClose }: { game: React.RefObject<CityGame | null>; w: WorldState; onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const ctx = ref.current?.getContext('2d')
    if (ctx) game.current?.drawMap(ctx, 1100, HALF, true)
  }, [game])
  const legend = [
    ['#ffffff', 'You and cars'],
    ['#ffb547', 'Objective, scam caller'],
    ['#ff2e4d', 'Scam call now'],
    ['#36e2ff', 'Hideout'],
    ['#7b8aa8', 'Street camera'],
    ['#5aa2ff', 'Cash machine'],
    ['#ff8fa0', 'Fake QR code'],
    ['#c08bff', 'Billboard'],
    ['#ffe14d', 'Power box'],
    ['#d98b4a', 'Tea stall'],
    ['#c79be6', 'Metro'],
  ]
  const perks = perksOf(w)
  const next = RANKS[perks.rank + 1]
  const xp = w.baseXp + w.xp
  return (
    <div className="absolute inset-0 z-20 overflow-y-auto bg-[#070a12]/92 p-4" role="dialog" aria-label="City map and side jobs" onClick={onClose}>
      <div className="mx-auto flex min-h-full max-w-6xl flex-col items-center justify-center gap-5 md:flex-row md:items-start">
        <canvas ref={ref} width={1100} height={1100} className="aspect-square max-h-[86dvh] w-full max-w-[86dvh] rounded-xl border border-white/20" />
        <div className="w-full shrink-0 md:w-80">
          <h2 className="font-display text-3xl leading-none tracking-wide">Side jobs</h2>
          <ul className="mt-3 space-y-2.5">
            {JOBS.map((j) => {
              const n = Math.min(j.total, w[j.id].length)
              return (
                <li key={j.id}>
                  <div className="flex justify-between gap-3 text-sm">
                    <b className={n >= j.total ? 'text-safe' : ''}>{j.title}</b>
                    <span className="font-mono text-white/70">
                      {n}/{j.total}
                    </span>
                  </div>
                  <p className="text-xs leading-snug text-white/65">{j.desc}</p>
                  <div className="mt-1 h-1 overflow-hidden rounded-sm bg-white/15">
                    <div className={`h-full ${n >= j.total ? 'bg-safe' : 'bg-amber'}`} style={{ width: `${(n / j.total) * 100}%` }} />
                  </div>
                </li>
              )
            })}
          </ul>
          <h2 className="mt-5 font-display text-3xl leading-none tracking-wide">{RANKS[perks.rank].title}</h2>
          <p className="mt-1 text-sm text-white/75">{RANKS[perks.rank].perk}</p>
          {next && (
            <p className="mt-1 text-sm text-amber">
              {next.title} in {next.xp - xp} XP: {next.perk.toLowerCase()}
            </p>
          )}
          <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            {legend.map(([c, t]) => (
              <li key={t} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: c }} /> {t}
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-white/60">{TOUCH ? 'Tap to close' : 'Tab or click to close'}</p>
        </div>
      </div>
    </div>
  )
}

function TouchPad({ game, action, nearCar, driving, onHack, onCar }: { game: React.RefObject<CityGame | null>; action: string | null; nearCar: boolean; driving: boolean; onHack: () => void; onCar: () => void }) {
  const base = useRef<HTMLDivElement>(null)
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const set = (e: React.PointerEvent) => {
    const r = base.current!.getBoundingClientRect()
    let x = (e.clientX - r.left - r.width / 2) / (r.width / 2)
    let y = (e.clientY - r.top - r.height / 2) / (r.height / 2)
    const l = Math.hypot(x, y)
    if (l > 1) {
      x /= l
      y /= l
    }
    setKnob({ x, y })
    game.current?.setStick(x, -y)
  }
  const stop = () => {
    setKnob({ x: 0, y: 0 })
    game.current?.setStick(0, 0)
  }
  return (
    <>
      <div
        ref={base}
        className="pointer-events-auto absolute bottom-5 left-5 h-32 w-32 touch-none rounded-full border-2 border-white/25 bg-black/40"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          set(e)
        }}
        onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && set(e)}
        onPointerUp={stop}
        onPointerCancel={stop}
        aria-label="Move"
      >
        <div className="absolute left-1/2 top-1/2 h-14 w-14 rounded-full bg-white/70" style={{ transform: `translate(calc(-50% + ${knob.x * 36}px), calc(-50% + ${knob.y * 36}px))` }} />
      </div>
      <div className="pointer-events-auto absolute bottom-6 right-5 flex flex-col items-end gap-3">
        {(nearCar || driving) && (
          <button type="button" onClick={onCar} className="flex h-14 items-center gap-2 rounded-full bg-white px-5 font-semibold text-black">
            <Car size={20} /> {driving ? 'Get out' : 'Drive'}
          </button>
        )}
        <button type="button" onClick={onHack} disabled={!action} className="flex h-16 items-center gap-2 rounded-full bg-cyan px-6 font-semibold text-black disabled:bg-white/20 disabled:text-white/60">
          {action === 'Cut the call' ? <PhoneOff size={20} /> : action?.startsWith('Pe') || action?.startsWith('Pull') ? <Hand size={20} /> : action ? <Zap size={20} /> : <Crosshair size={20} />} {action ?? 'Aim at something'}
        </button>
      </div>
    </>
  )
}
