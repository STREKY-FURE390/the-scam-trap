import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Crosshair, Lock, Moon, Radio, ShieldOff, Skull, Timer, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { sound } from '../audio/sound'
import { CineButton } from '../components/ui'
import { DAYS } from '../data/feed'
import { RINGS, type Ring } from '../data/rings'
import { E, N, S, W, isSolved, makeCircuit, powered, rotate, type Circuit } from '../game/circuit'
import { TRACES_PER_NIGHT, openLeads } from '../game/sim'
import type { Difficulty, RunState } from '../game/types'

/*
 * Night Ops: after each day, the Cyber Cell's trace desk lets you follow
 * the leads you reported. Pick a ring on the city map, read its profile,
 * then breach its server by routing a signal through a rotating circuit
 * before the trace window closes.
 */

const HACK: Record<Difficulty, { size: number; seconds: number }> = {
  rookie: { size: 4, seconds: 50 },
  detective: { size: 5, seconds: 45 },
  cybercop: { size: 5, seconds: 32 },
}

type RingState = 'busted' | 'lead' | 'burned' | 'unknown'

// Cyber Cell position in map units (viewBox 100 x 62.5).
const HQ = { x: 62, y: 55 }
const MAP_H = 62.5

export function NightOps({
  run,
  dayIdx,
  onBreach,
  onDone,
}: {
  run: RunState
  dayIdx: number
  onBreach: (ringId: string, success: boolean) => void
  onDone: () => void
}) {
  const leads = openLeads(run)
  const stateOf = (r: Ring): RingState => (run.busted?.includes(r.id) ? 'busted' : run.burned?.includes(r.id) ? 'burned' : leads.includes(r.id) ? 'lead' : 'unknown')
  const [used, setUsed] = useState(0)
  const [sel, setSel] = useState<string | null>(() => leads[0] ?? null)
  const [hacking, setHacking] = useState<Ring | null>(null)
  const [lastResult, setLastResult] = useState<{ ring: Ring; ok: boolean } | null>(null)
  const tracesLeft = TRACES_PER_NIGHT - used
  const ring = RINGS.find((r) => r.id === sel) ?? null
  const last = dayIdx >= DAYS.length - 1
  const done = tracesLeft <= 0 || leads.length === 0

  useEffect(() => {
    sound.play('whoosh')
  }, [])

  // If the selected ring was just resolved, keep it selected so its new state shows.
  const onResult = (ok: boolean) => {
    if (!hacking) return
    onBreach(hacking.id, ok)
    setLastResult({ ring: hacking, ok })
    setUsed((u) => u + 1)
    setHacking(null)
  }

  return (
    <main className="relative min-h-dvh overflow-hidden bg-[#04060a]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_20%,rgba(54,226,255,0.08),transparent_60%)]" />
      <div className="relative mx-auto flex min-h-dvh max-w-7xl flex-col gap-4 px-3 py-4 sm:px-6 lg:flex-row">
        {/* Map */}
        <section className="flex min-w-0 flex-1 flex-col">
          <header className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="label flex items-center gap-2 !text-cyan">
                <Moon size={14} /> Night Ops · after Day {dayIdx + 1}
              </p>
              <h1 className="font-display text-4xl tracking-wide sm:text-5xl">Trace them back.</h1>
              <p className="max-w-xl text-sm text-white/60">
                Every scam you reported with a clue gave the Cyber Cell a lead. Pick one on the map, read the profile, then breach their server before the trace window closes.
              </p>
            </div>
            <div className="glass flex items-center gap-3 rounded-xl px-3 py-2 font-mono text-sm" aria-live="polite">
              <Radio size={16} className="text-cyan" />
              <span>
                Traces left <b className={tracesLeft ? 'text-cyan' : 'text-white/40'}>{tracesLeft}</b>/{TRACES_PER_NIGHT}
              </span>
              <span className="text-white/30">·</span>
              <span>
                Rings down <b className="text-safe">{run.busted?.length ?? 0}</b>/{RINGS.length}
              </span>
            </div>
          </header>
          <CityMap rings={RINGS} stateOf={stateOf} selected={sel} onSelect={(id) => (sound.play('click'), setSel(id))} />
        </section>

        {/* Side panel */}
        <aside className="flex w-full shrink-0 flex-col gap-3 lg:w-[380px]">
          <AnimatePresence mode="wait">
            {lastResult && (
              <motion.div
                key={lastResult.ring.id + String(lastResult.ok)}
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className={`rounded-xl border p-3 text-sm ${lastResult.ok ? 'border-safe/40 bg-safe/10 text-safe' : 'border-alert/40 bg-alert/10 text-alert'}`}
                role="status"
              >
                <b className="font-display text-lg tracking-wide">{lastResult.ok ? `${lastResult.ring.name}: offline` : 'Trace lost'}</b>
                <p className="text-white/80">{lastResult.ok ? lastResult.ring.takedown + ' Their scams stop reaching you.' : `${lastResult.ring.name} noticed and moved servers. That lead is burned.`}</p>
              </motion.div>
            )}
          </AnimatePresence>

          <Dossier ring={ring} state={ring ? stateOf(ring) : null} canBreach={tracesLeft > 0} onBreach={() => ring && (sound.play('warning'), setHacking(ring))} />

          <div className="glass rounded-2xl p-3">
            <h2 className="label mb-2">Signals</h2>
            <ul className="space-y-1">
              {RINGS.map((r) => {
                const st = stateOf(r)
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => (sound.play('click'), setSel(r.id))}
                      className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition ${sel === r.id ? 'bg-white/10' : 'hover:bg-white/5'}`}
                    >
                      <StateDot st={st} />
                      <span className={`flex-1 truncate ${st === 'unknown' ? 'text-white/40' : ''}`}>{st === 'unknown' ? 'Unknown signal' : r.name}</span>
                      <span className="font-mono text-[10px] uppercase tracking-widest text-white/45">{st === 'lead' ? 'lead' : st === 'busted' ? 'offline' : st === 'burned' ? 'lost' : r.district}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>

          <CineButton variant={done ? 'primary' : 'ghost'} onClick={onDone} icon={<ArrowRight size={18} />}>
            {last ? 'See final report' : done ? `Sleep · Day ${dayIdx + 2}` : `Skip to Day ${dayIdx + 2}`}
          </CineButton>
          {leads.length === 0 && !lastResult && (
            <p className="text-xs text-white/50">No open leads tonight. Open a scam and tap its clues before you block it, and the Cyber Cell can trace it.</p>
          )}
        </aside>
      </div>

      <AnimatePresence>{hacking && <BreachPuzzle key={hacking.id} ring={hacking} difficulty={run.difficulty} onResult={onResult} />}</AnimatePresence>
    </main>
  )
}

function StateDot({ st }: { st: RingState }) {
  if (st === 'busted') return <Skull size={14} className="text-safe" aria-label="offline" />
  if (st === 'burned') return <ShieldOff size={14} className="text-white/35" aria-label="lead lost" />
  if (st === 'lead') return <Crosshair size={14} className="animate-pulse text-cyan" aria-label="lead" />
  return <span className="mx-[3px] inline-block h-2 w-2 rounded-full bg-amber/40" aria-label="unknown" />
}

/* ───────── City map ───────── */

function CityMap({ rings, stateOf, selected, onSelect }: { rings: Ring[]; stateOf: (r: Ring) => RingState; selected: string | null; onSelect: (id: string) => void }) {
  // Deterministic city blocks.
  const blocks = useMemo(() => {
    const out: { x: number; y: number; w: number; h: number; o: number }[] = []
    let s = 11
    const r = () => ((s = (s * 9301 + 49297) % 233280), s / 233280)
    for (let gx = 0; gx < 100; gx += 6.25) {
      for (let gy = 0; gy < MAP_H; gy += 6.25) {
        if (Math.abs(gy + gx * 0.18 - 34) < 4) continue // the river
        const n = 1 + Math.floor(r() * 3)
        for (let k = 0; k < n; k++) out.push({ x: gx + 0.8 + r() * 2.5, y: gy + 0.8 + r() * 2.5, w: 1.2 + r() * 2.2, h: 1.2 + r() * 2.2, o: 0.05 + r() * 0.12 })
      }
    }
    return out
  }, [])
  const sel = rings.find((r) => r.id === selected)
  const selState = sel ? stateOf(sel) : null

  return (
    <div className="glass relative overflow-hidden rounded-2xl">
      <svg viewBox={`0 0 100 ${MAP_H}`} className="block w-full" role="img" aria-label="Night map of the city with scam ring locations">
        <defs>
          <pattern id="grid" width="6.25" height="6.25" patternUnits="userSpaceOnUse">
            <path d="M6.25 0H0V6.25" fill="none" stroke="rgba(54,226,255,0.07)" strokeWidth="0.15" />
          </pattern>
          <radialGradient id="glow">
            <stop offset="0" stopColor="#36e2ff" stopOpacity="0.5" />
            <stop offset="1" stopColor="#36e2ff" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="100" height={MAP_H} fill="#05080d" />
        <rect width="100" height={MAP_H} fill="url(#grid)" />
        {blocks.map((b, i) => (
          <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} fill="#9fdcff" opacity={b.o} rx="0.2" />
        ))}
        {/* River and main roads */}
        <path d="M-2 36 C 20 30, 35 32, 50 25 S 80 20, 102 16" fill="none" stroke="#0b2236" strokeWidth="3.4" />
        <path d="M-2 36 C 20 30, 35 32, 50 25 S 80 20, 102 16" fill="none" stroke="#123a57" strokeWidth="0.3" strokeDasharray="1 1.5" />
        {['M0 12 H100', 'M0 50 H100', 'M25 0 V62.5', 'M62 0 V62.5', 'M0 62 L100 6'].map((d) => (
          <path key={d} d={d} stroke="rgba(255,181,71,0.13)" strokeWidth="0.45" fill="none" />
        ))}

        {/* Trace line to the selected lead */}
        {sel && (selState === 'lead' || selState === 'busted') && (
          <motion.path
            key={sel.id}
            d={`M${HQ.x} ${HQ.y} Q ${(HQ.x + sel.x) / 2} ${Math.min(HQ.y, sel.y * 0.625) - 8} ${sel.x} ${sel.y * 0.625}`}
            fill="none"
            stroke={selState === 'busted' ? '#3dffa8' : '#36e2ff'}
            strokeWidth="0.35"
            strokeDasharray="1.2 0.8"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.9, ease: 'easeOut' }}
          />
        )}

        {/* Cyber Cell HQ */}
        <g transform={`translate(${HQ.x} ${HQ.y})`}>
          <circle r="3" fill="url(#glow)" />
          <rect x="-1" y="-1" width="2" height="2" fill="#36e2ff" transform="rotate(45)" />
          <text y="3.4" textAnchor="middle" fontSize="1.6" fill="#36e2ff" fontFamily="JetBrains Mono, monospace" letterSpacing="0.15">
            CYBER CELL
          </text>
        </g>

        {rings.map((r) => {
          const st = stateOf(r)
          const x = r.x
          const y = r.y * 0.625
          const color = st === 'busted' ? '#3dffa8' : st === 'lead' ? '#36e2ff' : st === 'burned' ? '#5b6270' : '#ffb547'
          const isSel = r.id === selected
          return (
            <g
              key={r.id}
              transform={`translate(${x} ${y})`}
              onClick={() => onSelect(r.id)}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
              aria-label={st === 'unknown' ? 'Unknown signal' : `${r.name}, ${st}`}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect(r.id)}
            >
              <circle r="4" fill="transparent" />
              {st === 'lead' && (
                <circle r="2.2" fill="none" stroke={color} strokeWidth="0.25">
                  <animate attributeName="r" values="1.2;3.6" dur="1.6s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values="0.9;0" dur="1.6s" repeatCount="indefinite" />
                </circle>
              )}
              {isSel && <circle r="2.6" fill="none" stroke="white" strokeWidth="0.2" strokeDasharray="0.6 0.6" />}
              {st === 'busted' ? (
                <path d="M-1 -1 L1 1 M1 -1 L-1 1" stroke={color} strokeWidth="0.5" />
              ) : (
                <circle r={st === 'unknown' ? 0.7 : 1.1} fill={color} opacity={st === 'unknown' ? 0.6 : 1} />
              )}
              <text y="-2.2" textAnchor="middle" fontSize="1.5" fill={color} fontFamily="JetBrains Mono, monospace" opacity={st === 'unknown' && !isSel ? 0.55 : 1}>
                {st === 'unknown' ? '???' : r.codename}
              </text>
              <text y="3.1" textAnchor="middle" fontSize="1.2" fill="rgba(255,255,255,0.45)" fontFamily="Inter, sans-serif">
                {r.district}
              </text>
            </g>
          )
        })}
      </svg>
      <div className="pointer-events-none absolute bottom-2 left-3 flex flex-wrap gap-3 font-mono text-[10px] uppercase tracking-widest text-white/50">
        <span className="text-cyan">● lead</span>
        <span className="text-safe">✕ offline</span>
        <span className="text-amber/70">● unknown</span>
      </div>
    </div>
  )
}

/* ───────── Dossier ───────── */

function Dossier({ ring, state, canBreach, onBreach }: { ring: Ring | null; state: RingState | null; canBreach: boolean; onBreach: () => void }) {
  if (!ring || !state) return <div className="glass rounded-2xl p-4 text-sm text-white/55">Select a signal on the map.</div>
  if (state === 'unknown')
    return (
      <div className="glass rounded-2xl p-4">
        <p className="label !text-amber">Unknown signal · {ring.district}</p>
        <p className="mt-2 text-sm text-white/70">Something is sending scams from here, but you have nothing on them yet.</p>
        <p className="mt-2 text-xs text-white/50">To get a lead: during the day, open one of their messages, tap at least one clue, then block and report it.</p>
      </div>
    )
  return (
    <motion.div key={ring.id} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} className="glass rounded-2xl p-4">
      <p className={`label ${state === 'busted' ? '!text-safe' : state === 'burned' ? '!text-white/40' : '!text-cyan'}`}>
        {state === 'busted' ? 'Offline' : state === 'burned' ? 'Lead lost' : 'Lead'} · {ring.codename}
      </p>
      <h2 className="font-display text-3xl tracking-wide">{ring.name}</h2>
      <p className="text-xs text-white/50">{ring.district}</p>
      <p className="mt-2 text-sm text-white/80">{ring.method}</p>
      <ul className="mt-3 space-y-1 font-mono text-xs text-white/70">
        {ring.profile.map((p, i) => (
          <motion.li key={p} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 + i * 0.25 }} className="flex gap-2">
            <span className="text-cyan">&gt;</span> {p}
          </motion.li>
        ))}
      </ul>
      {state === 'lead' && (
        <div className="mt-4">
          <CineButton variant="primary" onClick={onBreach} disabled={!canBreach} icon={<Lock size={18} />}>
            {canBreach ? 'Breach their server' : 'No traces left tonight'}
          </CineButton>
        </div>
      )}
      {state === 'busted' && <p className="mt-3 text-sm text-safe">{ring.takedown}</p>}
    </motion.div>
  )
}

/* ───────── Breach puzzle ───────── */

function BreachPuzzle({ ring, difficulty, onResult }: { ring: Ring; difficulty: Difficulty; onResult: (ok: boolean) => void }) {
  const { size, seconds } = HACK[difficulty]
  const [start] = useState(() => makeCircuit(size, Math.floor(Math.random() * 1e9)))
  const [turns, setTurns] = useState<number[]>(() => start.tiles.map(() => 0))
  const [left, setLeft] = useState(seconds)
  const [cursor, setCursor] = useState(start.startRow * size)
  const [phase, setPhase] = useState<'play' | 'won' | 'lost'>('play')
  const finished = useRef(false)

  const circuit: Circuit = useMemo(() => ({ ...start, tiles: start.tiles.map((m, i) => spinN(m, turns[i])) }), [start, turns])
  const live = useMemo(() => powered(circuit), [circuit])
  const solved = isSolved(circuit)

  const end = (ok: boolean) => {
    if (finished.current) return
    finished.current = true
    setPhase(ok ? 'won' : 'lost')
    sound.play(ok ? 'success' : 'fail')
    window.setTimeout(() => onResult(ok), 1500)
  }

  useEffect(() => {
    if (solved && phase === 'play') end(true)
  })

  useEffect(() => {
    if (phase !== 'play') return
    const id = window.setInterval(() => setLeft((l) => Math.max(0, +(l - 0.1).toFixed(1))), 100)
    return () => clearInterval(id)
  }, [phase])
  useEffect(() => {
    if (left <= 0 && phase === 'play') end(false)
    if (phase === 'play' && left <= 10 && Math.abs(left - Math.round(left)) < 0.05) sound.play('heart')
  })

  const turn = (i: number) => {
    if (phase !== 'play') return
    sound.play('click')
    setTurns((t) => t.map((v, k) => (k === i ? v + 1 : v)))
  }

  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (phase !== 'play') return
      const x = cursor % size
      const y = Math.floor(cursor / size)
      const k = e.key.toLowerCase()
      const mv = (nx: number, ny: number) => setCursor(Math.max(0, Math.min(size - 1, ny)) * size + Math.max(0, Math.min(size - 1, nx)))
      if (k === 'arrowleft' || k === 'a') mv(x - 1, y)
      else if (k === 'arrowright' || k === 'd') mv(x + 1, y)
      else if (k === 'arrowup' || k === 'w') mv(x, y - 1)
      else if (k === 'arrowdown' || k === 's') mv(x, y + 1)
      else if (k === ' ' || k === 'enter') turn(cursor)
      else if (k === 'escape') end(false)
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', fn, true)
    return () => window.removeEventListener('keydown', fn, true)
  })

  const pct = left / seconds
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-40 overflow-y-auto bg-black/80 p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={`Breach ${ring.name}`}>
      <motion.div initial={{ scale: 0.94, y: 10 }} animate={{ scale: 1, y: 0 }} className="glass-strong mx-auto my-[max(0.75rem,calc(50dvh-21rem))] w-full max-w-[min(32rem,calc(100dvh-14rem+4rem))] rounded-2xl p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="label !text-cyan">Breach · {ring.codename}</p>
            <h2 className="font-display text-3xl tracking-wide">Route the trace</h2>
            <p className="text-xs text-white/60">Rotate the nodes so the signal runs from the Cyber Cell (left) to their server (right).</p>
          </div>
          <button type="button" onClick={() => end(false)} className="rounded-lg p-2 text-white/60 hover:bg-white/10" aria-label="Abort breach (the lead is lost)">
            <X size={18} />
          </button>
        </div>

        <div className="mt-3 flex items-center gap-2 font-mono text-sm">
          <Timer size={16} className={left <= 10 ? 'text-alert' : 'text-cyan'} />
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
            <div className={`h-full ${left <= 10 ? 'bg-alert' : 'bg-cyan'}`} style={{ width: `${pct * 100}%` }} />
          </div>
          <span className={left <= 10 ? 'text-alert' : ''}>{left.toFixed(1)}s</span>
        </div>

        <div className="relative mt-4 flex items-center gap-1">
          <Port side="left" row={start.startRow} size={size} live={live.has(start.startRow * size) && !!(circuit.tiles[start.startRow * size] & W)} label="CELL" />
          <div className="grid flex-1 gap-1" style={{ gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))` }}>
            {start.tiles.map((m, i) => (
              <button
                key={i}
                type="button"
                onClick={() => (setCursor(i), turn(i))}
                className={`aspect-square rounded-md border transition ${i === cursor ? 'border-white/60' : 'border-white/10'} ${live.has(i) ? 'bg-cyan/10' : 'bg-white/[0.03]'} hover:border-white/40`}
                aria-label={`Node ${(i % size) + 1}, ${Math.floor(i / size) + 1}${live.has(i) ? ', powered' : ''}`}
              >
                <svg viewBox="0 0 40 40" className="h-full w-full">
                  <g style={{ transform: `rotate(${turns[i] * 90}deg)`, transformOrigin: '20px 20px', transition: 'transform 140ms ease-out' }}>
                    <TilePaths mask={m} on={live.has(i)} />
                  </g>
                </svg>
              </button>
            ))}
          </div>
          <Port side="right" row={start.endRow} size={size} live={solved} label="SRV" />
        </div>

        <AnimatePresence>
          {phase !== 'play' && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={`mt-4 rounded-xl p-3 text-center font-display text-2xl tracking-widest ${phase === 'won' ? 'bg-safe/15 text-safe' : 'bg-alert/15 text-alert'}`} role="status">
              {phase === 'won' ? 'BREACH COMPLETE' : 'TRACE LOST'}
            </motion.div>
          )}
        </AnimatePresence>
        <p className="mt-3 text-center text-[11px] text-white/45">Click a node to rotate it · keyboard: arrows move, Space rotates, Esc aborts</p>
      </motion.div>
    </motion.div>
  )
}

const spinN = (m: number, n: number) => {
  for (let k = 0; k < n % 4; k++) m = rotate(m)
  return m
}

function TilePaths({ mask, on }: { mask: number; on: boolean }) {
  const c = on ? '#36e2ff' : 'rgba(255,255,255,0.35)'
  const sw = on ? 5 : 4
  return (
    <>
      <rect width="40" height="40" fill="transparent" />
      {mask & N ? <line x1="20" y1="20" x2="20" y2="0" stroke={c} strokeWidth={sw} strokeLinecap="square" /> : null}
      {mask & E ? <line x1="20" y1="20" x2="40" y2="20" stroke={c} strokeWidth={sw} strokeLinecap="square" /> : null}
      {mask & S ? <line x1="20" y1="20" x2="20" y2="40" stroke={c} strokeWidth={sw} strokeLinecap="square" /> : null}
      {mask & W ? <line x1="20" y1="20" x2="0" y2="20" stroke={c} strokeWidth={sw} strokeLinecap="square" /> : null}
      <circle cx="20" cy="20" r={on ? 4 : 3} fill={c} />
    </>
  )
}

function Port({ side, row, size, live, label }: { side: 'left' | 'right'; row: number; size: number; live: boolean; label: string }) {
  return (
    <div className="relative w-8 self-stretch">
      <div className="absolute flex w-8 -translate-y-1/2 flex-col items-center" style={{ top: `${((row + 0.5) / size) * 100}%` }}>
        <div className={`h-1.5 w-full rounded ${live ? 'bg-cyan shadow-[0_0_10px_#36e2ff]' : side === 'left' ? 'bg-cyan/60' : 'bg-alert/60'}`} />
        <span className={`mt-1 font-mono text-[9px] ${side === 'left' ? 'text-cyan' : 'text-alert'}`}>{label}</span>
      </div>
    </div>
  )
}
