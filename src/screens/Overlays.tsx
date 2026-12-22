import { Home, Play, RotateCcw, Settings as Cog, BookOpen, Skull } from 'lucide-react'
import { useState } from 'react'
import { CineButton, Modal } from '../components/ui'
import type { Settings } from '../game/storage'
import { useSettings } from '../settings'

export function SettingsModal({ open, onClose, onResetAll, allOpen, onAllOpen }: { open: boolean; onClose: () => void; onResetAll: () => void; allOpen: boolean; onAllOpen: (v: boolean) => void }) {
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
        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-white/10 bg-black/30 p-3.5">
          <span>
            <span className="block font-semibold">Open every night</span>
            <span className="text-sm text-white/65">Play any night without finishing the one before it.</span>
          </span>
          <input type="checkbox" checked={allOpen} onChange={(e) => onAllOpen(e.target.checked)} className="h-6 w-6 accent-[#ffb35c]" />
        </label>
        <div className="rounded-xl border border-alert/30 bg-alert/5 p-3.5">
          {!confirm ? (
            <button type="button" onClick={() => setConfirm(true)} className="text-sm text-alert underline">
              Erase saved night, story progress and achievements…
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
  const groups: [string, [string, string][]][] = [
    [
      'Getting around',
      [
        ['Move', 'WASD to walk, Shift to run, mouse to look. E gets you in and out of a parked car, Space is the handbrake.'],
        ['Find your way', 'The amber marker is the next thing to do. Tab opens the map, your side jobs and your rank.'],
        ['Use anything', 'Put the dot on a person or a thing to see what it is, then press F.'],
      ],
    ],
    [
      'Your phone',
      [
        ['Cut calls', 'A red beam is somebody talking to a scammer. Get close, aim, press F and join the circuit before they pay.'],
        ['Cameras and callers', 'Hacked cameras put callers on your map. Clone a caller’s phone to learn where the ring works.'],
        ['Hideouts', 'Breach the server at the cyan beam and that ring never calls again.'],
        ['Street hacks', 'Signals, billboards, power boxes and car alarms use battery bars. Bars come back slowly, or all at once at a tea stall.'],
      ],
    ],
    [
      'Trouble',
      [
        ['Guards', 'They see about 24 metres, and 9 in a blackout. Break their line of sight, jam an earpiece, set off a car alarm, or get in a car.'],
        ['Following', 'Stay between 9 and 40 metres. When he looks back, get behind something.'],
        ['Chases', 'Stay within 30 metres and your phone jams the engine. Ramming helps, and so does turning his signal red.'],
        ['Losing the night', 'The city can only lose so much money. A failed step starts again; a lost night starts from the first mission.'],
      ],
    ],
  ]
  return (
    <Modal open={open} onClose={onClose} title="How to play">
      <div className="space-y-5">
        {groups.map(([name, items]) => (
          <section key={name}>
            <h3 className="font-display text-2xl leading-none text-sodium">{name}</h3>
            <dl className="mt-2 space-y-2">
              {items.map(([t, d]) => (
                <div key={t}>
                  <dt className="font-semibold">{t}</dt>
                  <dd className="text-white/75">{d}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <p className="text-sm text-white/65">In a circuit, click the nodes, or use the arrow keys and Space. M mutes and Esc pauses. On a phone, use the stick and buttons on screen and drag to look around. The night saves as you play.</p>
      </div>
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
            Restart this night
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
