import { AnimatePresence, motion } from 'framer-motion'
import { Award } from 'lucide-react'
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { Toasts, type Toast } from './components/ui'
import { ACHIEVEMENTS } from './data/meta'
import { clearSave, loadAchievements, loadSave, writeAchievements, type CitySave } from './game/storage'
import type { Difficulty } from './game/types'
import { CityBriefing, CityEnd } from './screens/CityScreens'
import { Intro } from './screens/Intro'
import { MainMenu } from './screens/Menu'
import { CreditsModal, DifficultyModal, HowToModal, PauseModal, SettingsModal } from './screens/Overlays'
import { useSettings } from './settings'
import type { WorldState } from './world/rules'

// The 3D city loads only when needed, so the menu stays fast.
const loadCity = () => import('./screens/OpenCity')
const OpenCity = lazy(loadCity)

type Screen = 'menu' | 'intro' | 'briefing' | 'city' | 'end'
type Overlay = null | 'difficulty' | 'settings' | 'howto' | 'credits' | 'pause'

export default function App() {
  const [screen, setScreen] = useState<Screen>('menu')
  const [difficulty, setDifficulty] = useState<Difficulty>('rookie')
  const [resume, setResume] = useState<CitySave | null>(null)
  const [night, setNight] = useState(0)
  const [result, setResult] = useState<WorldState | null>(null)
  const [save, setSave] = useState<CitySave | null>(loadSave)
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [returnTo, setReturnTo] = useState<Overlay>(null)
  const [achievements, setAchievements] = useState<string[]>(loadAchievements)
  const [toasts, setToasts] = useState<Toast[]>([])
  const toastId = useRef(0)
  const { settings, update } = useSettings()

  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = ++toastId.current
    setToasts((ts) => [...ts, { ...t, id }])
    window.setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 4200)
  }, [])

  const earned = useRef(achievements)
  const checkAchievements = useCallback(
    (w: WorldState) => {
      const fresh = ACHIEVEMENTS.filter((a) => !earned.current.includes(a.id) && a.test(w))
      if (!fresh.length) return
      earned.current = [...earned.current, ...fresh.map((a) => a.id)]
      setAchievements(earned.current)
      writeAchievements(earned.current)
      fresh.forEach((a) => toast({ title: `Achievement: ${a.title}`, body: a.desc, tone: 'amber', icon: <Award size={20} /> }))
    },
    [toast],
  )

  const openOverlay = (o: Overlay, from: Overlay = null) => {
    setReturnTo(from)
    setOverlay(o)
  }
  const closeOverlay = () => {
    setOverlay(returnTo)
    setReturnTo(null)
  }

  const enterCity = (from: CitySave | null) => {
    setResume(from)
    setNight((n) => n + 1)
    setOverlay(null)
    setScreen('city')
  }
  const startNew = (d: Difficulty) => {
    clearSave()
    setSave(null)
    setDifficulty(d)
    setOverlay(null)
    void loadCity()
    // The cinematic plays once per visit; replays go straight to the briefing.
    setScreen(screen === 'menu' ? 'intro' : 'briefing')
  }
  const continueGame = () => {
    const s = loadSave()
    if (!s) return
    setDifficulty(s.world.difficulty)
    enterCity(s)
  }
  const quitToMenu = () => {
    setSave(loadSave())
    setOverlay(null)
    setScreen('menu')
  }
  const pause = useCallback(() => setOverlay((o) => o ?? 'pause'), [])
  const onEnd = useCallback(
    (w: WorldState) => {
      clearSave()
      setSave(null)
      checkAchievements(w)
      setResult(w)
      setScreen('end')
    },
    [checkAchievements],
  )

  // Esc pauses the intro (the city handles its own keys); M mutes.
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      if (e.key === 'Escape' && screen === 'intro' && !overlay) setOverlay('pause')
      if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey) update({ muted: !settings.muted })
    }
    window.addEventListener('keydown', fn)
    return () => window.removeEventListener('keydown', fn)
  })

  const paused = overlay !== null

  return (
    <div className="grain relative min-h-dvh">
      {screen !== 'city' && <div className="vignette" />}
      <AnimatePresence mode="wait">
        <motion.div key={screen === 'city' ? `city-${night}` : screen} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
          {screen === 'menu' && (
            <MainMenu
              save={save}
              achievements={achievements}
              onStart={() => openOverlay('difficulty')}
              onContinue={continueGame}
              onHowTo={() => openOverlay('howto')}
              onSettings={() => openOverlay('settings')}
              onCredits={() => openOverlay('credits')}
            />
          )}
          {screen === 'intro' && <Intro paused={paused} onDone={() => setScreen('briefing')} />}
          {screen === 'briefing' && <CityBriefing difficulty={difficulty} onStart={() => enterCity(null)} />}
          {screen === 'city' && (
            <Suspense fallback={<p className="grid min-h-dvh place-items-center font-display text-3xl tracking-wide text-white/70">Building the city…</p>}>
              <OpenCity key={night} difficulty={difficulty} resume={resume} paused={paused} onPause={pause} onProgress={checkAchievements} onEnd={onEnd} />
            </Suspense>
          )}
          {screen === 'end' && result && <CityEnd world={result} earned={achievements} onReplay={() => openOverlay('difficulty')} onMenu={quitToMenu} />}
        </motion.div>
      </AnimatePresence>

      <DifficultyModal open={overlay === 'difficulty'} hasSave={!!save} onClose={closeOverlay} onPick={startNew} />
      <SettingsModal
        open={overlay === 'settings'}
        onClose={closeOverlay}
        onResetAll={() => {
          clearSave()
          writeAchievements([])
          earned.current = []
          setAchievements([])
          setSave(null)
          toast({ title: 'All progress erased', tone: 'alert' })
        }}
      />
      <HowToModal open={overlay === 'howto'} onClose={closeOverlay} />
      <CreditsModal open={overlay === 'credits'} onClose={closeOverlay} />
      <PauseModal
        open={overlay === 'pause'}
        onResume={() => setOverlay(null)}
        onSettings={() => openOverlay('settings', 'pause')}
        onHowTo={() => openOverlay('howto', 'pause')}
        onRestart={() => startNew(difficulty)}
        onQuit={quitToMenu}
      />
      <Toasts toasts={toasts} bottom={screen === 'city'} />
    </div>
  )
}
