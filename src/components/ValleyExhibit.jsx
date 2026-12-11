import { useEffect, useRef, useState } from 'react'

export function ValleyExhibit() {
  const canvas = useRef(null)
  const scene = useRef(null)
  const [live, setLive] = useState(() => sessionStorage.getItem('paragame_scenery') !== 'paused' &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches && !navigator.connection?.saveData)
  const [visible, setVisible] = useState(() => !document.hidden)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')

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
    if (!live || !visible) return
    let active = true
    let idle
    async function openExhibit() {
      try {
        const { LobbyScene3D } = await import('../game/renderer3d')
        if (!active) return
        scene.current = new LobbyScene3D(canvas.current)
        scene.current.setRunning(true)
        setReady(true)
      } catch (reason) {
        if (!active) return
        console.error('Cannot open the valley preview:', reason)
        setError('3D unavailable · illustrated view')
        setReady(false)
        setLive(false)
      }
    }
    // Let the menu paint and give a quick Play click priority over the optional scenery.
    let timer
    if (scene.current) scene.current.setRunning(true)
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
  }, [live, visible])

  return (
    <figure className="valley-exhibit">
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
      <figcaption>
        <span>{error || 'Plate I · Nesting grounds'}</span>
        <button type="button" aria-pressed={live} onClick={() => {
          setError('')
          sessionStorage.setItem('paragame_scenery', live ? 'paused' : 'live')
          setLive(!live)
        }}>
          {live ? 'Pause scenery' : 'Animate scenery'}
        </button>
      </figcaption>
    </figure>
  )
}
