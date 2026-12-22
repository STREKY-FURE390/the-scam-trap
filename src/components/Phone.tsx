import { motion, useMotionValue, useTransform, type PanInfo } from 'framer-motion'
import { Ban, Check, Globe, Heart, IndianRupee, Loader2, MessageCircle, MessageSquare, PhoneIncoming, PhoneOff, Phone as PhoneIcon, ShieldAlert, ShieldCheck, UserRound, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { DIFFICULTIES } from '../data/meta'
import { flagIds, tplOf } from '../game/sim'
import type { Channel, Difficulty, FeedTemplate, LiveItem } from '../game/types'

export const CHANNEL: Record<Channel, { icon: typeof MessageSquare; label: string; tint: string }> = {
  sms: { icon: MessageSquare, label: 'SMS', tint: 'text-cyan' },
  whatsapp: { icon: MessageCircle, label: 'Chat', tint: 'text-safe' },
  call: { icon: PhoneIncoming, label: 'Call', tint: 'text-amber' },
  upi: { icon: IndianRupee, label: 'PayNow', tint: 'text-[#b38bff]' },
  link: { icon: Globe, label: 'Link', tint: 'text-cyan' },
  amma: { icon: Heart, label: 'Amma', tint: 'text-[#ff7aa8]' },
}

/** Splits "text [[id|clue]] text" into plain strings and clue spans. */
export function parseBody(body: string): (string | { flag: string; text: string })[] {
  const out: (string | { flag: string; text: string })[] = []
  const re = /\[\[(\w+)\|([^\]]+)\]\]/g
  let last = 0
  for (const m of body.matchAll(re)) {
    if (m.index! > last) out.push(body.slice(last, m.index))
    out.push({ flag: m[1], text: m[2] })
    last = m.index! + m[0].length
  }
  if (last < body.length) out.push(body.slice(last))
  return out
}

const SWIPE = 110

export function FeedCard({
  item,
  now,
  selected,
  disabled,
  onOpen,
  onTrust,
  onBlock,
}: {
  item: LiveItem
  now: number
  selected: boolean
  disabled: boolean
  onOpen: () => void
  onTrust: () => void
  onBlock: () => void
}) {
  const t = tplOf(item)
  const C = CHANNEL[t.channel]
  const x = useMotionValue(0)
  const bg = useTransform(x, [-150, 0, 150], ['rgba(255,46,77,0.45)', 'rgba(0,0,0,0)', 'rgba(61,255,168,0.4)'])
  const total = item.expires - item.born
  const left = Math.max(0, item.expires - now)
  const pct = item.verifyUntil !== null ? 1 : Math.max(0, Math.min(1, left / total))
  const urgent = pct < 0.35
  const dragged = useRef(false)

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (info.offset.x > SWIPE) onTrust()
    else if (info.offset.x < -SWIPE) onBlock()
    window.setTimeout(() => (dragged.current = false), 0)
  }

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: -24, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, x: 0, scale: 0.9, transition: { duration: 0.18 } }}
      className="relative list-none"
    >
      <motion.div className="absolute inset-0 flex items-center justify-between rounded-2xl px-4 font-display text-lg tracking-widest" style={{ background: bg }} aria-hidden>
        <span className="text-white">← {t.channel === 'call' ? 'DECLINE' : 'BLOCK'}</span>
        <span className="text-white">TRUST →</span>
      </motion.div>
      <motion.button
        type="button"
        drag={disabled ? false : 'x'}
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.85}
        dragSnapToOrigin
        style={{ x }}
        onDragStart={() => (dragged.current = true)}
        onDragEnd={onDragEnd}
        onClick={() => !dragged.current && onOpen()}
        aria-label={`${t.sender}: ${t.preview}. ${Math.ceil(left)} seconds left. Open to inspect.`}
        className={`relative w-full touch-pan-y cursor-grab select-none rounded-2xl border bg-[#151922] p-3 text-left shadow-lg active:cursor-grabbing ${
          selected ? 'border-cyan/80 ring-2 ring-cyan/40' : 'border-white/10'
        } ${t.channel === 'amma' ? 'bg-[#1d1520]' : ''}`}
      >
        <div className="flex items-start gap-2.5">
          <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-white/5 ${C.tint}`}>
            <C.icon size={16} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-white">{t.sender}</span>
              <span className="shrink-0 font-mono text-[0.6rem] uppercase text-white/40">{C.label}</span>
            </span>
            <span className="block truncate text-[0.7rem] text-white/45">{t.senderNote}</span>
            <span className="mt-1 block text-[0.83rem] leading-snug text-white/85">{t.preview}</span>
          </span>
          <StatusBadge item={item} />
        </div>
        <span className="mt-2 block h-1 overflow-hidden rounded-full bg-white/10" aria-hidden>
          <span
            className={`block h-full rounded-full transition-[width] duration-150 ${item.verifyUntil !== null ? 'bg-cyan/70' : urgent ? 'bg-alert' : 'bg-amber'}`}
            style={{ width: `${pct * 100}%` }}
          />
        </span>
      </motion.button>
    </motion.li>
  )
}

function StatusBadge({ item }: { item: LiveItem }) {
  const t = tplOf(item)
  if (item.verifyUntil !== null)
    return (
      <span className="flex shrink-0 items-center gap-1 rounded-full bg-cyan/15 px-2 py-0.5 font-mono text-[0.6rem] text-cyan">
        <Loader2 size={11} className="animate-spin" /> checking
      </span>
    )
  if (item.verified)
    return t.truth === 'real' ? (
      <span className="flex shrink-0 items-center gap-1 rounded-full bg-safe/15 px-2 py-0.5 font-mono text-[0.6rem] text-safe">
        <ShieldCheck size={11} /> genuine
      </span>
    ) : (
      <span className="flex shrink-0 items-center gap-1 rounded-full bg-alert/20 px-2 py-0.5 font-mono text-[0.6rem] text-alert">
        <ShieldAlert size={11} /> scam
      </span>
    )
  if (item.revealed.length)
    return <span className="shrink-0 rounded-full bg-amber/15 px-2 py-0.5 font-mono text-[0.6rem] text-amber">{item.revealed.length} clue{item.revealed.length > 1 ? 's' : ''}</span>
  return null
}

/** Full message view: tap suspicious words to collect clues, verify, then decide. */
export function InspectSheet({
  item,
  now,
  difficulty,
  onClose,
  onFlag,
  onVerify,
  onTrust,
  onBlock,
}: {
  item: LiveItem
  now: number
  difficulty: Difficulty
  onClose: () => void
  onFlag: (f: string) => void
  onVerify: () => void
  onTrust: () => void
  onBlock: () => void
}) {
  const t = tplOf(item)
  const C = CHANNEL[t.channel]
  const parts = useMemo(() => parseBody(t.body), [t.body])
  const ids = flagIds(t)
  const left = Math.max(0, Math.ceil(item.expires - now))
  const scam = t.truth === 'scam'
  const verifyTotal = DIFFICULTIES[difficulty].verify
  const verifying = item.verifyUntil !== null
  const vPct = verifying ? 1 - (item.verifyUntil! - now) / verifyTotal : 0
  const url = t.channel === 'link' ? parts.find((p) => typeof p !== 'string' && p.flag === 'url') : null
  let n = 0

  return (
    <motion.section
      role="dialog"
      aria-label={`Message from ${t.sender}`}
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ type: 'spring', damping: 28, stiffness: 300 }}
      className="absolute inset-x-0 bottom-0 z-20 flex max-h-[88%] flex-col rounded-t-3xl border-t border-white/15 bg-[#0e1117] shadow-[0_-20px_60px_rgba(0,0,0,0.7)]"
    >
      <div className="flex items-center gap-2.5 border-b border-white/10 px-4 py-3">
        <span className={`grid h-9 w-9 place-items-center rounded-full bg-white/5 ${C.tint}`}>
          <C.icon size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{t.sender}</div>
          <div className="truncate text-xs text-white/50">{t.senderNote}</div>
        </div>
        <span className={`font-mono text-sm tabular-nums ${left <= 4 ? 'text-alert' : 'text-white/60'}`}>{verifying ? '⏸' : `${left}s`}</span>
        <button type="button" onClick={onClose} aria-label="Close (Enter)" className="grid h-9 w-9 place-items-center rounded-full hover:bg-white/10">
          <X size={18} />
        </button>
      </div>

      <div className="no-scrollbar flex-1 overflow-y-auto px-4 py-3">
        {url && typeof url !== 'string' && (
          <div className="mb-3 flex items-center gap-2 rounded-lg bg-black/60 px-3 py-2 font-mono text-xs text-white/70">
            <Globe size={13} /> <span className="truncate">{url.text}</span>
          </div>
        )}
        <p className="rounded-2xl rounded-tl-sm bg-[#1b2030] p-3.5 text-[0.95rem] leading-relaxed text-white/90">
          {parts.map((p, i) => {
            if (typeof p === 'string') return <span key={i}>{p}</span>
            const found = item.revealed.includes(p.flag)
            const num = ++n
            return (
              <button
                key={i}
                type="button"
                onClick={() => onFlag(p.flag)}
                aria-label={found ? `Clue found: ${p.text}` : `Inspect “${p.text}” (key ${num})`}
                className={`inline rounded px-0.5 text-left transition [box-decoration-break:clone] ${found ? (scam ? 'bg-alert/25 text-[#ffb3bf] ring-1 ring-alert/60' : 'bg-safe/20 text-[#b4ffdc] ring-1 ring-safe/50') : 'hover:bg-white/10'}`}
              >
                {p.text}
              </button>
            )
          })}
        </p>
        <div className="mt-2 flex items-center justify-between font-mono text-[0.65rem] uppercase tracking-widest text-white/45">
          <span>Tap anything that looks off</span>
          <span className="text-amber">
            {item.revealed.length}/{ids.length} clues
          </span>
        </div>
        {item.revealed.length > 0 && (
          <ul className="mt-2 space-y-1.5">
            {ids
              .filter((f) => item.revealed.includes(f))
              .map((f) => (
                <li key={f} className={`flex gap-2 rounded-lg border p-2 text-xs ${scam ? 'border-alert/30 bg-alert/5 text-white/80' : 'border-safe/30 bg-safe/5 text-white/80'}`}>
                  {scam ? <ShieldAlert size={14} className="mt-0.5 shrink-0 text-alert" /> : <ShieldCheck size={14} className="mt-0.5 shrink-0 text-safe" />}
                  {t.flags[f]}
                </li>
              ))}
          </ul>
        )}
        <div className="mt-3">
          {item.verified ? (
            <div className={`rounded-lg p-2.5 text-sm font-semibold ${scam ? 'bg-alert/15 text-alert' : 'bg-safe/15 text-safe'}`}>
              {scam ? 'Official number says: we never sent this. It’s a SCAM.' : 'Official number confirms: this is genuine.'}
            </div>
          ) : verifying ? (
            <div className="rounded-lg border border-cyan/40 p-2.5 text-sm text-cyan">
              <div className="flex items-center gap-2">
                <Loader2 size={14} className="animate-spin" /> On hold with the official helpline… (other messages keep coming)
              </div>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/10">
                <div className="h-full bg-cyan" style={{ width: `${Math.min(100, vPct * 100)}%` }} />
              </div>
            </div>
          ) : (
            <button type="button" onClick={onVerify} className="flex w-full items-center justify-center gap-2 rounded-lg border border-cyan/50 bg-cyan/10 p-2.5 text-sm font-semibold text-cyan hover:bg-cyan/20">
              <PhoneIcon size={15} /> Verify on the official number (V) · {verifyTotal}s
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 border-t border-white/10 p-3">
        <SheetButton tone="block" onClick={onBlock} icon={<Ban size={16} />}>
          {t.reportLabel}
          <Kbd>←</Kbd>
        </SheetButton>
        <SheetButton tone="trust" onClick={onTrust} icon={<Check size={16} />}>
          {t.actLabel}
          <Kbd>→</Kbd>
        </SheetButton>
      </div>
    </motion.section>
  )
}

function Kbd({ children }: { children: ReactNode }) {
  return <span className="ml-1 hidden rounded border border-white/25 px-1 font-mono text-[0.6rem] sm:inline">{children}</span>
}

function SheetButton({ tone, children, onClick, icon }: { tone: 'block' | 'trust'; children: ReactNode; onClick: () => void; icon: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-12 items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-center text-[0.8rem] font-semibold leading-tight transition active:scale-[0.98] ${
        tone === 'block' ? 'border-alert/60 bg-alert/15 text-[#ffc2cb] hover:bg-alert/25' : 'border-safe/50 bg-safe/10 text-[#c2ffe3] hover:bg-safe/20'
      }`}
    >
      {icon}
      <span>{children}</span>
    </button>
  )
}

/** Takes over the phone while a call rings or a scammer is talking. */
export function CallScreen({ item, now, onDecline, onAnswer, onGiveIn, talkSeconds }: { item: LiveItem; now: number; onDecline: () => void; onAnswer: () => void; onGiveIn: () => void; talkSeconds: number }) {
  const t: FeedTemplate = tplOf(item)
  const lines = t.lines ?? []
  const startedAt = item.expires - talkSeconds
  const shown = item.answered ? Math.min(lines.length, 1 + Math.floor((now - startedAt) / 2)) : 0
  const ringLeft = Math.max(0, Math.ceil(item.expires - now))
  const [dots, setDots] = useState('')
  useEffect(() => {
    const id = window.setInterval(() => setDots((d) => (d.length >= 3 ? '' : d + '.')), 400)
    return () => clearInterval(id)
  }, [])

  return (
    <motion.section
      role="dialog"
      aria-label={`${item.answered ? 'On a call with' : 'Incoming call from'} ${t.sender}`}
      initial={{ opacity: 0, scale: 1.04 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      className={`absolute inset-0 z-30 flex flex-col items-center justify-between px-5 pb-6 pt-10 text-center ${item.answered ? 'bg-gradient-to-b from-[#2a0a12] to-[#0b0d12]' : 'bg-gradient-to-b from-[#0f2a2f] to-[#0b0d12]'}`}
    >
      <div>
        <div className="font-mono text-xs uppercase tracking-[0.3em] text-white/50">{item.answered ? `On call · ${Math.max(0, Math.floor(now - startedAt))}s` : `Incoming call${dots}`}</div>
        <div className={`mx-auto mt-5 grid h-24 w-24 place-items-center rounded-full ${item.answered ? 'bg-alert/20' : 'bg-white/10 pulse-ring'}`}>
          {/^[+\d]/.test(t.sender) ? <UserRound size={44} className="text-white/70" /> : <span className="font-display text-4xl">{t.sender.replace(/[^A-Za-z]/g, '').slice(0, 2)}</span>}
        </div>
        <div className="mt-4 text-xl font-semibold">{t.sender}</div>
        <div className="text-sm text-white/55">{t.senderNote}</div>
        {!item.answered && <div className="mt-1 font-mono text-xs text-white/40">rings out in {ringLeft}s</div>}
      </div>

      {item.answered && (
        <ul className="my-4 w-full space-y-2 text-left" aria-live="polite">
          {lines.slice(0, shown).map((l, i) => (
            <motion.li key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl rounded-tl-sm bg-white/10 px-3 py-2 text-sm text-white/90">
              “{l}”
            </motion.li>
          ))}
        </ul>
      )}

      {item.answered ? (
        <div className="grid w-full grid-cols-2 gap-3">
          <button type="button" onClick={onDecline} className="flex min-h-14 flex-col items-center justify-center rounded-2xl bg-alert font-semibold text-white">
            <PhoneOff size={20} /> Hang up <span className="font-mono text-[0.6rem] opacity-70">←</span>
          </button>
          <button type="button" onClick={onGiveIn} className="flex min-h-14 flex-col items-center justify-center rounded-2xl border border-white/20 bg-white/5 px-2 text-sm font-semibold text-white/80">
            {t.actLabel} <span className="font-mono text-[0.6rem] opacity-70">→</span>
          </button>
        </div>
      ) : (
        <div className="flex w-full justify-around">
          <button type="button" onClick={onDecline} className="flex flex-col items-center gap-1.5 text-sm" aria-label={`${t.reportLabel} (left arrow)`}>
            <span className="grid h-16 w-16 place-items-center rounded-full bg-alert shadow-[0_0_30px_rgba(255,46,77,0.5)]">
              <PhoneOff size={26} />
            </span>
            Decline ←
          </button>
          <button type="button" onClick={onAnswer} className="flex flex-col items-center gap-1.5 text-sm" aria-label="Answer (right arrow)">
            <span className="grid h-16 w-16 place-items-center rounded-full bg-safe text-black shadow-[0_0_30px_rgba(61,255,168,0.5)]">
              <PhoneIcon size={26} />
            </span>
            Answer →
          </button>
        </div>
      )}
    </motion.section>
  )
}
