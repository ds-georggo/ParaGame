import { useEffect, useId, useRef, useState } from 'react'
import { ModelSwitch } from './ModelSwitch'
import { UNIT_LIST } from '../game/constants'
import { getCampaignUnlockedUnits } from '../game/campaign'
import { SPECIMENS } from '../game/specimens'
import { readSetting, writeSetting } from '../lib/storage'

export function ValleyExhibit({ modelLooks, onModelLook }) {
  const exhibitId = useId()
  const canvas = useRef(null)
  const scene = useRef(null)
  const [live, setLive] = useState(() => readSetting('paragame_scenery', 'sessionStorage') !== 'paused' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches && !navigator.connection?.saveData)
  const [visible, setVisible] = useState(() => !document.hidden)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [study, setStudy] = useState(false)
  const [species, setSpecies] = useState('raptor')
  const [pose, setPose] = useState('rest')
  const [modelStatus, setModelStatus] = useState({})
  const presentation = useRef(null)

  useEffect(() => {
    presentation.current = [modelLooks, study, pose, species]
    scene.current?.setPresentation(...presentation.current)
  }, [modelLooks, study, pose, species])

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const motionChanged = () => { if (preference.matches) setLive(false) }
    const visibility = () => setVisible(!document.hidden)
    preference.addEventListener('change', motionChanged)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      preference.removeEventListener('change', motionChanged)
      document.removeEventListener('visibilitychange', visibility)
      scene.current?.dispose()
      scene.current = null
    }
  }, [])

  useEffect(() => {
    if ((!live && !study) || !visible) return
    let active = true
    let idle
    async function openExhibit() {
      try {
        const { LobbyScene3D } = await import('../game/renderer3d')
        if (!active) return
        scene.current = new LobbyScene3D(canvas.current, (type, status) => {
          setModelStatus((previous) => ({ ...previous, [type]: status }))
        })
        scene.current.setPresentation(...presentation.current)
        scene.current.setRunning(live)
        setReady(true)
      } catch (reason) {
        if (!active) return
        console.error('Cannot open the valley preview:', reason)
        setError('3D unavailable · illustrated view')
        setReady(false)
        setStudy(false)
        setLive(false)
      }
    }
    // Let the menu paint and give a quick Play click priority over the optional scenery.
    let timer
    if (scene.current) scene.current.setRunning(live)
    else if (study) openExhibit()
    else timer = window.setTimeout(() => {
      if (window.requestIdleCallback) idle = window.requestIdleCallback(openExhibit, { timeout: 1500 })
      else openExhibit()
    }, 850)
    return () => {
      active = false
      window.clearTimeout(timer)
      if (idle !== undefined) window.cancelIdleCallback(idle)
      scene.current?.setRunning(false)
    }
  }, [live, visible, study])

  return (
    <>
      <div className="lobby-scene-tools" role="group" aria-label="Valley options">
        <button type="button" aria-expanded={study} aria-controls={exhibitId}
          onClick={() => { setError(''); setStudy(!study) }}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M10 5C8 3.5 5 3.5 2 4v11c3-.5 6-.5 8 1 2-1.5 5-1.5 8-1V4c-3-.5-6-.5-8 1Zm0 0v11" />
          </svg>
          {study ? 'Back to valley' : 'Dinosaur study'}
        </button>
        <button type="button" onClick={() => {
          setError('')
          writeSetting('paragame_scenery', live ? 'paused' : 'live', 'sessionStorage')
          setLive(!live)
        }}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d={live ? 'M7 4v12m6-12v12' : 'm6 4 9 6-9 6Z'} />
          </svg>
          {live ? 'Pause scenery' : 'Animate scenery'}
        </button>
        {error && <span role="status">{error}</span>}
      </div>
      <figure id={exhibitId} className={`valley-exhibit${study ? ' specimen-study' : ''}`}
        aria-label={study ? undefined : 'Nesting grounds'}>
      <div className={`valley-backdrop ${live && visible ? 'moving' : ''}`} aria-hidden="true">
      <svg className="valley-cover" viewBox="0 0 480 320" preserveAspectRatio="xMidYMid slice" role="img" aria-label="An ochre sun rising over the nesting valley">
        <defs>
          <linearGradient id="dawn" x2="0" y2="1"><stop stopColor="#dbad73" /><stop offset="1" stopColor="#fae8b3" /></linearGradient>
          <pattern id="strata" width="13" height="9" patternUnits="userSpaceOnUse"><path d="m0 7 6-2m4-4 3-1" stroke="#ffe8b7" opacity=".21" /></pattern>
        </defs>
        <path fill="url(#dawn)" d="M0 0h480v320H0z" />
        <circle cx="337" cy="106" r="57" fill="#ffedbc" />
        <path fill="#ba9162" d="M0 146 69 98l39 13 54-45 47 36 30-7 54 46 36-10 57 9 53-54 41 17v217H0Z" />
        <path fill="#817f5d" d="m0 131 63 17 75-20 54 24 72-36 37 10 54-24 41 11 84-26v233H0Z" />
        <path fill="#5a7060" d="m0 191 67-28 62 12 86-25 94 32 69-22 51-14 51 9v165H0Z" />
        <path fill="#d0bb86" d="M480 175q-150 8-220 44t-140 34q150 4 207-29t153-28Z" />
        <path fill="#384e41" d="m0 202 33-9 49 19 75 4 83 21 80-8 71 19 89-11v83H0Z" />
        <path fill="#27382f" d="m0 240 75-11 60 14 82-6 68 18 105-7 90 18v54H0Z" />
        <path fill="url(#strata)" d="m0 240 75-11 60 14 82-6 68 18 105-7 90 18v54H0Z" />
        <g fill="#283a30" stroke="#283a30" strokeLinejoin="round">
          <path d="M53 182q32 16 66 6 22-14 44-5l11-12 6-16 9-5 15 2 6 8-15 2-4 10-10 10-9 12-10 3-7 14 8 4-2 2-14-2 5-18-8-4-10 4-9 11 1 4-8 1 5-10 6-13q-27 4-50-8Z" />
          <path className="valley-kites" d="m259 74 13 3 10-7-8 11-2 1Zm24-12 8 2 7-5-6 8Z" />
        </g>
        <path fill="#1e3028" d="M0 129q17-13 34 1-13-3-19 2 17 0 25 14-13-8-24-8 17 14 16 26-9-13-17-17l6 61-8-1-3-65-10 10ZM459 193q-24-27-43-26l22 10-10-2 25 19q-22-12-36-5l33 9-23 4 27-1-14 38h7l14-37 19 4v-41l-16 23 7-22Z" />
      </svg>
      <canvas ref={canvas} className={`valley-live ${ready ? 'ready' : ''}`} aria-hidden="true" />
      </div>
      {study && (
        <figcaption>
          <span>
            Field specimen · {SPECIMENS[species].plate}{' '}
            {getCampaignUnlockedUnits().has(species) && <em className="unlocked-pill">Unlocked</em>}
          </span>
          <div className="specimen-options">
            <label>Species <select value={species} onChange={(e) => setSpecies(e.target.value)}>
              {UNIT_LIST.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
            </select></label>
            <ModelSwitch species={species} looks={modelLooks} onChange={onModelLook} status={modelStatus[species]} />
            <label>Motion <select value={pose} onChange={(e) => setPose(e.target.value)}>
              {['rest','move','act'].map((value,i) => <option key={value} value={value}>{SPECIMENS[species].clips[i]}</option>)}
            </select></label>
          </div>
        </figcaption>
      )}
      </figure>
    </>
  )
}
