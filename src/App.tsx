import { AnimatePresence, motion } from 'framer-motion'
import { Award } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { sound } from './audio/sound'
import { Toasts, type Toast } from './components/ui'
import { DAYS } from './data/feed'
import { ACHIEVEMENTS } from './data/meta'
import { applyDay, earnedAchievements, endNight, newRun, resolveBreach } from './game/sim'
import { clearSave, loadAchievements, loadSave, writeAchievements, writeSave } from './game/storage'
import type { DaySummary, Difficulty, RunState } from './game/types'
import { DayBriefing, DayResult } from './screens/DayScreens'
import { Dossier, Intro } from './screens/Intro'
import { MainMenu } from './screens/Menu'
import { CreditsModal, DifficultyModal, HowToModal, PauseModal, SettingsModal } from './screens/Overlays'
import { NightOps } from './screens/NightOps'
import { PhoneGame } from './screens/PhoneGame'
import { Report } from './screens/Report'
import { useSettings } from './settings'

type Screen = 'menu' | 'intro' | 'dossier' | 'briefing' | 'play' | 'dayend' | 'night' | 'report'
type Overlay = null | 'difficulty' | 'settings' | 'howto' | 'credits' | 'pause'

export default function App() {
  const [screen, setScreen] = useState<Screen>('menu')
  const [run, setRun] = useState<RunState | null>(null)
  const [beforeDay, setBeforeDay] = useState<RunState | null>(null)
  const [lastDay, setLastDay] = useState<DaySummary | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [save, setSave] = useState<RunState | null>(loadSave)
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

  // Save between days; a finished run clears the save.
  useEffect(() => {
    if (!run) return
    if (run.finished) {
      clearSave()
      setSave(null)
    } else {
      writeSave(run)
      setSave(run)
    }
  }, [run])

  // Achievements unlock as days are completed.
  useEffect(() => {
    if (!run) return
    const fresh = earnedAchievements(run).filter((a) => !achievements.includes(a))
    if (!fresh.length) return
    const next = [...achievements, ...fresh]
    setAchievements(next)
    writeAchievements(next)
    fresh.forEach((id) => {
      const a = ACHIEVEMENTS.find((x) => x.id === id)!
      toast({ title: `Achievement: ${a.title}`, body: a.desc, tone: 'amber', icon: <Award size={20} /> })
    })
  }, [run, achievements, toast])

  const openOverlay = (o: Overlay, from: Overlay = null) => {
    setReturnTo(from)
    setOverlay(o)
  }
  const closeOverlay = () => {
    setOverlay(returnTo)
    setReturnTo(null)
  }

  const startNew = (d: Difficulty) => {
    clearSave()
    setRun(newRun(d))
    setOverlay(null)
    setScreen('intro')
  }
  const continueGame = () => {
    const s = loadSave()
    if (!s) return
    setRun(s)
    setScreen('briefing')
    toast({ title: 'Progress restored', body: `Day ${s.dayIdx + 1} · ₹${s.money.toLocaleString('en-IN')}`, tone: 'cyan' })
  }
  const quitToMenu = () => {
    setSave(loadSave())
    setOverlay(null)
    setScreen('menu')
  }

  const runRef = useRef(run)
  runRef.current = run
  const onDayEnd = useCallback((d: DaySummary) => {
    const r = runRef.current
    if (!r) return
    setBeforeDay(r)
    setRun(applyDay(r, d))
    setLastDay(d)
    setScreen('dayend')
  }, [])

  // Global keys: Esc pause, M mute.
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      const inGame = screen === 'play' || screen === 'intro'
      if (e.key === 'Escape' && inGame && !overlay) setOverlay('pause')
      if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey) update({ muted: !settings.muted })
    }
    window.addEventListener('keydown', fn)
    return () => window.removeEventListener('keydown', fn)
  })

  // Dev only: open #night to jump straight to Night Ops from the saved run.
  useEffect(() => {
    if (!import.meta.env.DEV || location.hash !== '#night') return
    const s = loadSave()
    if (!s?.days.length) return
    setRun(s)
    setLastDay(s.days[s.days.length - 1])
    setScreen('night')
  }, [])

  const paused = overlay !== null

  return (
    <div className="grain relative min-h-dvh">
      <div className="vignette" />
      <AnimatePresence mode="wait">
        <motion.div key={screen === 'play' ? `play-${attempt}` : screen} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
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
          {screen === 'intro' && <Intro paused={paused} onDone={() => setScreen('dossier')} />}
          {screen === 'dossier' && run && <Dossier run={run} onBegin={() => setScreen('briefing')} />}
          {screen === 'briefing' && run && (
            <DayBriefing
              dayIdx={run.dayIdx}
              money={run.money}
              busted={run.busted}
              onStart={() => {
                sound.play('whoosh')
                setAttempt((a) => a + 1)
                setScreen('play')
              }}
            />
          )}
          {screen === 'play' && run && <PhoneGame key={attempt} dayIdx={run.dayIdx} difficulty={run.difficulty} money={run.money} paused={paused} onPause={() => openOverlay('pause')} onDayEnd={onDayEnd} busted={run.busted} />}
          {screen === 'dayend' && run && lastDay && (
            <DayResult
              summary={lastDay}
              last={lastDay.dayIdx >= DAYS.length - 1}
              onNext={() => setScreen(lastDay.broke ? 'report' : 'night')}
              onRetry={() => {
                if (beforeDay) setRun(beforeDay)
                setAttempt((a) => a + 1)
                setScreen('play')
              }}
            />
          )}
          {screen === 'night' && run && lastDay && (
            <NightOps
              run={run}
              dayIdx={lastDay.dayIdx}
              onBreach={(id, ok) => setRun((r) => (r ? resolveBreach(r, id, ok) : r))}
              onDone={() => {
                setRun((r) => (r ? endNight(r, lastDay.dayIdx) : r))
                setScreen(run.finished ? 'report' : 'briefing')
              }}
            />
          )}
          {screen === 'report' && run && <Report run={run} earned={achievements} onReplay={() => openOverlay('difficulty')} onMenu={quitToMenu} />}
        </motion.div>
      </AnimatePresence>

      <DifficultyModal open={overlay === 'difficulty'} hasSave={!!save} onClose={closeOverlay} onPick={startNew} />
      <SettingsModal
        open={overlay === 'settings'}
        onClose={closeOverlay}
        onResetAll={() => {
          clearSave()
          writeAchievements([])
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
        onRestart={() => run && startNew(run.difficulty)}
        onQuit={quitToMenu}
      />
      <Toasts toasts={toasts} />
    </div>
  )
}
