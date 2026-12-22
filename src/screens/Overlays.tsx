import { Home, Play, RotateCcw, Settings as Cog, BookOpen, Skull, Search, Shield, Target } from 'lucide-react'
import { useState } from 'react'
import { CineButton, Modal } from '../components/ui'
import { DIFFICULTIES } from '../data/meta'
import type { Difficulty } from '../game/types'
import type { Settings } from '../game/storage'
import { useSettings } from '../settings'

export function DifficultyModal({ open, onClose, onPick, hasSave }: { open: boolean; onClose: () => void; onPick: (d: Difficulty) => void; hasSave: boolean }) {
  const icons = { rookie: Shield, detective: Search, cybercop: Target }
  return (
    <Modal open={open} onClose={onClose} title="Choose difficulty" wide>
      {hasSave && <p className="mb-4 rounded-lg border border-amber/40 bg-amber/10 p-3 text-sm text-amber">Starting a new game replaces your saved game.</p>}
      <div className="grid gap-3 md:grid-cols-3">
        {(Object.keys(DIFFICULTIES) as Difficulty[]).map((d) => {
          const D = DIFFICULTIES[d]
          const Icon = icons[d]
          return (
            <button
              key={d}
              type="button"
              onClick={() => onPick(d)}
              className="group flex flex-col items-start justify-start rounded-2xl border border-white/12 bg-black/40 p-5 text-left transition hover:-translate-y-1 hover:border-alert/70 hover:bg-alert/5"
            >
              <Icon size={28} className="text-alert" />
              <div className="mt-3 font-display text-3xl tracking-wider">{D.label}</div>
              <div className="font-mono text-xs uppercase tracking-widest text-cyan">{D.tag}</div>
              <p className="mt-2 text-sm text-white/70">{D.desc}</p>
            </button>
          )
        })}
      </div>
    </Modal>
  )
}

export function SettingsModal({ open, onClose, onResetAll }: { open: boolean; onClose: () => void; onResetAll: () => void }) {
  const { settings, update } = useSettings()
  const [confirm, setConfirm] = useState(false)
  return (
    <Modal open={open} onClose={onClose} title="Settings">
      <div className="space-y-3">
        <div className="rounded-xl border border-white/10 bg-black/30 p-3.5">
          <label htmlFor="vol" className="flex justify-between font-semibold">
            Master volume <span className="font-mono text-cyan">{Math.round(settings.volume * 100)}%</span>
          </label>
          <input id="vol" type="range" min={0} max={1} step={0.05} value={settings.volume} onChange={(e) => update({ volume: Number(e.target.value) })} className="mt-2 w-full accent-[#36e2ff]" />
        </div>
        <Toggle settings={settings} update={update} k="muted" label="Mute all sound" desc="Silences effects, ambience and video audio." />
        <Toggle settings={settings} update={update} k="ambience" label="Background ambience" desc="Low cinematic drone and city rumble." />
        <Toggle settings={settings} update={update} k="captions" label="Captions" desc="Text for dialogue, ringtones and alerts." />
        <div className="rounded-xl border border-white/10 bg-black/30 p-3.5">
          <label htmlFor="motion" className="font-semibold">
            Reduced motion
          </label>
          <select id="motion" value={settings.reducedMotion} onChange={(e) => update({ reducedMotion: e.target.value as Settings['reducedMotion'] })} className="mt-2 w-full rounded-lg border border-white/15 bg-char p-2.5">
            <option value="system">Follow system setting</option>
            <option value="on">On: minimal animation</option>
            <option value="off">Off: full cinematic motion</option>
          </select>
        </div>
        <div className="rounded-xl border border-white/10 bg-black/30 p-3.5">
          <label htmlFor="graphics" className="font-semibold">
            Graphics
          </label>
          <select id="graphics" value={settings.graphics} onChange={(e) => update({ graphics: e.target.value as Settings['graphics'] })} className="mt-2 w-full rounded-lg border border-white/15 bg-char p-2.5">
            <option value="auto">Auto: match this computer</option>
            <option value="high">High: wet reflections, shadows, glow</option>
            <option value="low">Low: fastest</option>
          </select>
        </div>
        <div className="rounded-xl border border-white/10 bg-black/30 p-3.5">
          <span className="font-semibold">Text size</span>
          <div className="mt-2 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Text size">
            {(['normal', 'large', 'xl'] as const).map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={settings.textSize === s}
                onClick={() => update({ textSize: s })}
                className={`rounded-lg border py-2 capitalize ${settings.textSize === s ? 'border-cyan bg-cyan/10 text-cyan' : 'border-white/15 text-white/70'}`}
              >
                {s === 'xl' ? 'Extra large' : s}
              </button>
            ))}
          </div>
        </div>
        <div className="rounded-xl border border-alert/30 bg-alert/5 p-3.5">
          {!confirm ? (
            <button type="button" onClick={() => setConfirm(true)} className="text-sm text-alert underline">
              Erase saved game and achievements…
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span>This cannot be undone.</span>
              <CineButton
                variant="danger"
                className="!min-h-9 !py-1 !text-base"
                onClick={() => {
                  onResetAll()
                  setConfirm(false)
                }}
              >
                Erase everything
              </CineButton>
              <CineButton className="!min-h-9 !py-1 !text-base" onClick={() => setConfirm(false)}>
                Cancel
              </CineButton>
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}

export function HowToModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const steps = [
    ['Move', 'WASD to walk, Shift to run, mouse to look. Press E next to a parked car to drive it. Space is the handbrake.'],
    ['Scan', 'Put the dot on anyone to see who they are and what they are doing.'],
    ['Cut scam calls', 'A red beam marks a victim on the phone with a scammer. Get close, aim, press F and finish the hack before they pay.'],
    ['Find the scammers', 'Hack street cameras (F) to mark nearby callers on your map. Clone a caller’s phone to learn which ring they work for.'],
    ['Take the ring down', 'Enough leads reveal a hideout with a cyan beam. Breach its server and that ring never calls anyone again.'],
    ['Win the night', 'Take down enough rings before the city loses too much money. If a hack fails you can try again, but victims lose time.'],
  ]
  return (
    <Modal open={open} onClose={onClose} title="How to play">
      <ol className="space-y-3">
        {steps.map(([t, d], i) => (
          <li key={t} className="flex gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-alert font-display text-xl">{i + 1}</span>
            <span>
              <span className="block font-semibold">{t}</span>
              <span className="text-white/70">{d}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-4 font-mono text-xs text-white/50">Keys: WASD move · Shift run · F hack · E car · Tab map · M mute · Esc pause. In a hack: click nodes, or arrows and Space. On a phone, use the on-screen stick and buttons and drag to look. The night saves as you play.</p>
    </Modal>
  )
}

export function CreditsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Credits">
      <div className="space-y-4 text-white/80">
        <p>
          <b className="font-display text-2xl tracking-wider text-white">The Scam Trap</b>
          <br />
          An open-world hacking game about the scams that hit Indian phones every day.
        </p>
        <p>Built with React, TypeScript, Vite, Tailwind CSS, Three.js, GSAP, Framer Motion and Lucide icons. The city, people and cars are generated in code. All sound is generated live with the Web Audio API.</p>
        <p>Cinematic footage: supplied by the project owner.</p>
        <p>Fonts: Bebas Neue, Inter and JetBrains Mono (SIL Open Font License).</p>
        <p className="rounded-lg border border-white/10 bg-black/30 p-3 text-sm">
          Every bank, app, person, phone number and website in this game is fictional. The game never connects to a real bank and never collects personal data. Real help in India: call <b>1930</b> or visit <b>cybercrime.gov.in</b>.
        </p>
      </div>
    </Modal>
  )
}

export function PauseModal({
  open,
  onResume,
  onSettings,
  onHowTo,
  onRestart,
  onQuit,
}: {
  open: boolean
  onResume: () => void
  onSettings: () => void
  onHowTo: () => void
  onRestart: () => void
  onQuit: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  return (
    <Modal open={open} onClose={onResume} title="Paused">
      <div className="flex flex-col gap-2.5">
        <CineButton variant="primary" onClick={onResume} icon={<Play size={18} />}>
          Resume
        </CineButton>
        <div className="grid grid-cols-2 gap-2.5">
          <CineButton onClick={onSettings} icon={<Cog size={18} />}>
            Settings
          </CineButton>
          <CineButton onClick={onHowTo} icon={<BookOpen size={18} />}>
            How to play
          </CineButton>
        </div>
        {!confirm ? (
          <CineButton variant="danger" onClick={() => setConfirm(true)} icon={<RotateCcw size={18} />}>
            Restart game
          </CineButton>
        ) : (
          <div className="rounded-xl border border-alert/40 bg-alert/10 p-3">
            <p className="mb-2 flex items-center gap-2 text-sm text-alert">
              <Skull size={16} /> Start the night again? Current progress will be lost.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <CineButton
                variant="danger"
                onClick={() => {
                  setConfirm(false)
                  onRestart()
                }}
              >
                Yes, restart
              </CineButton>
              <CineButton onClick={() => setConfirm(false)}>Cancel</CineButton>
            </div>
          </div>
        )}
        <CineButton onClick={onQuit} icon={<Home size={18} />}>
          Save and quit to menu
        </CineButton>
      </div>
    </Modal>
  )
}

function Toggle({ k, label, desc, settings, update }: { k: 'muted' | 'ambience' | 'captions'; label: string; desc: string; settings: Settings; update: (p: Partial<Settings>) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-white/10 bg-black/30 p-3.5">
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="text-sm text-white/55">{desc}</span>
      </span>
      <input type="checkbox" checked={settings[k]} onChange={(e) => update({ [k]: e.target.checked })} className="h-6 w-6 accent-[#ff2e4d]" />
    </label>
  )
}
