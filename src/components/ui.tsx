import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react'
import { sound } from '../audio/sound'

type Variant = 'primary' | 'ghost' | 'danger' | 'cyan'

export function CineButton({
  variant = 'ghost',
  icon,
  children,
  className = '',
  onClick,
  ...rest
}: ComponentProps<'button'> & { variant?: Variant; icon?: ReactNode }) {
  const styles: Record<Variant, string> = {
    primary:
      'bg-alert text-white border-alert shadow-[0_0_30px_-6px_rgb(255_46_77/0.8)] hover:bg-[#ff4762] hover:shadow-[0_0_40px_-4px_rgb(255_46_77/0.95)]',
    danger: 'bg-alert/10 text-alert border-alert/50 hover:bg-alert/20',
    cyan: 'bg-cyan/10 text-cyan border-cyan/50 hover:bg-cyan/20',
    ghost: 'bg-white/[0.04] text-white/90 border-white/15 hover:bg-white/10 hover:border-white/30',
  }
  return (
    <button
      type="button"
      {...rest}
      onMouseEnter={() => sound.play('hover')}
      onClick={(e) => {
        sound.play('click')
        onClick?.(e)
      }}
      className={`group relative inline-flex min-h-12 items-center justify-center gap-2.5 overflow-hidden rounded-lg border px-5 py-3 font-display text-xl tracking-[0.12em] transition-all duration-200 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-35 ${styles[variant]} ${className}`}
    >
      {icon}
      <span className="relative">{children}</span>
    </button>
  )
}

export function IconButton({ label, children, onClick, active, className = '' }: { label: string; children: ReactNode; onClick: () => void; active?: boolean; className?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onClick={() => {
        sound.play('click')
        onClick()
      }}
      className={`grid h-11 w-11 place-items-center rounded-lg border border-white/15 bg-black/40 text-white/85 backdrop-blur transition hover:border-cyan/60 hover:text-cyan ${className}`}
    >
      {children}
    </button>
  )
}

/** Accessible modal: focus trap-lite, Esc to close, labelled title. */
export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
  closable = true,
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  wide?: boolean
  closable?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const t = window.setTimeout(() => ref.current?.querySelector<HTMLElement>('button, [href], input, textarea, select')?.focus(), 30)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && closable) {
        e.stopPropagation()
        onClose()
      }
      if (e.key === 'Tab' && ref.current) {
        const f = [...ref.current.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input, textarea, select, [tabindex="0"]')]
        if (!f.length) return
        const first = f[0]
        const last = f[f.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      clearTimeout(t)
      window.removeEventListener('keydown', onKey, true)
      prev?.focus?.()
    }
  }, [open, onClose, closable])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && closable && onClose()}
        >
          <motion.div
            ref={ref}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
            initial={{ y: 30, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 20, opacity: 0 }}
            transition={{ type: 'spring', damping: 26, stiffness: 260 }}
            className={`glass-strong relative max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl p-5 sm:rounded-2xl sm:p-8 ${wide ? 'sm:max-w-5xl' : 'sm:max-w-xl'}`}
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <h2 id="modal-title" className="font-display text-4xl tracking-wider text-white">
                {title}
              </h2>
              {closable && (
                <IconButton label="Close" onClick={onClose}>
                  <X size={20} />
                </IconButton>
              )}
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

export interface Toast {
  id: number
  title: string
  body?: string
  tone: 'cyan' | 'alert' | 'safe' | 'amber'
  icon?: ReactNode
}
export function Toasts({ toasts, bottom }: { toasts: Toast[]; bottom?: boolean }) {
  const color = { cyan: 'border-cyan/50 text-cyan', alert: 'border-alert/60 text-alert', safe: 'border-safe/50 text-safe', amber: 'border-amber/60 text-amber' }
  return (
    <div className={bottom ? "pointer-events-none fixed bottom-64 right-3 z-[90] flex w-[min(88vw,20rem)] flex-col gap-2 sm:bottom-20 sm:right-5" : "pointer-events-none fixed right-3 top-20 z-[70] flex w-[min(92vw,340px)] flex-col gap-2 sm:right-5"} role="status" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            initial={{ x: 60, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 60, opacity: 0 }}
            className={`glass-strong flex items-start gap-3 rounded-xl border-l-4 p-3.5 ${color[t.tone]}`}
          >
            {t.icon && <div className="mt-0.5 shrink-0">{t.icon}</div>}
            <div>
              <div className="font-display text-lg leading-tight tracking-wider">{t.title}</div>
              {t.body && <div className="text-sm text-white/75">{t.body}</div>}
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

/** Captions bar: a text alternative for important audio. */
export function Caption({ text, show, top }: { text: string | null; show: boolean; top?: boolean }) {
  return (
    <div className={`pointer-events-none absolute inset-x-0 z-30 flex justify-center px-4 ${top ? 'top-36 sm:top-24' : 'bottom-24 sm:bottom-28'}`} aria-live="polite">
      <AnimatePresence mode="wait">
        {show && text && (
          <motion.p
            key={text}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="max-w-2xl rounded-md bg-black/75 px-4 py-2 text-center text-base leading-snug text-white sm:text-lg"
          >
            {text}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}

export const rupees = (n: number) => `₹${Math.abs(n).toLocaleString('en-IN')}`
