import { motion } from 'framer-motion'
import { Timer, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { sound } from '../audio/sound'
import { E, N, S, W, isSolved, makeCircuit, powered, rotate, type Circuit } from '../game/circuit'

/** The hack: rotate nodes until a signal runs from your phone to theirs, before the timer ends. */
export function BreachPuzzle({ label, title, hint, size, seconds, onResult }: { label: string; title: string; hint: string; size: number; seconds: number; onResult: (ok: boolean) => void }) {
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
    window.setTimeout(() => onResult(ok), 900)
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
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-40 overflow-y-auto bg-black/80 p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={title}>
      <motion.div initial={{ scale: 0.94, y: 10 }} animate={{ scale: 1, y: 0 }} className="glass-strong mx-auto my-[max(0.75rem,calc(50dvh-21rem))] w-full max-w-[min(32rem,calc(100dvh-14rem+4rem))] rounded-2xl p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="label !text-cyan">{label}</p>
            <h2 className="font-display text-3xl tracking-wide">{title}</h2>
            <p className="text-xs text-white/60">{hint}</p>
          </div>
          <button type="button" onClick={() => end(false)} className="rounded-lg p-2 text-white/60 hover:bg-white/10" aria-label="Abort hack">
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
          <Port side="left" row={start.startRow} size={size} live={live.has(start.startRow * size) && !!(circuit.tiles[start.startRow * size] & W)} label="YOU" />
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
          <Port side="right" row={start.endRow} size={size} live={solved} label="THEM" />
        </div>

        {/* The result takes the place of the help line, so the panel keeps its height. */}
        <div className="mt-3 flex h-10 items-center justify-center text-center" role="status">
          {phase === 'play' ? (
            <p className="text-[11px] text-white/60">Click a node to rotate it. Keyboard: arrows move, Space rotates, Esc aborts</p>
          ) : (
            <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={`w-full rounded-lg py-1 font-display text-2xl tracking-widest ${phase === 'won' ? 'bg-safe/15 text-safe' : 'bg-alert/15 text-alert'}`}>
              {phase === 'won' ? 'Access granted' : 'Connection lost'}
            </motion.p>
          )}
        </div>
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
