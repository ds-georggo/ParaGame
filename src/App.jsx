import { lazy, Suspense, useMemo, useState } from 'react'
import { Lobby } from './components/Lobby'

const GameView = lazy(() => import('./components/GameView').then((module) => ({ default: module.GameView })))

function getOrCreateClientId() {
  const key = 'paragame_client_id'
  let id = sessionStorage.getItem(key)
  if (!id) {
    id = `p_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`
    sessionStorage.setItem(key, id)
  }
  return id
}

function App() {
  const clientId = useMemo(() => getOrCreateClientId(), [])
  const [matchConfig, setMatchConfig] = useState(null)
  const [matchNonce, setMatchNonce] = useState(0)
  const [modelLooks, setModelLooks] = useState({})
  const chooseModel = (species, look) => setModelLooks((previous) => ({ ...previous, [species]: look }))

  const handleStartMatch = (config) => {
    setMatchConfig(config)
    setMatchNonce((n) => n + 1)
  }

  const handlePlayAgain = () => {
    if (!matchConfig) return
    setMatchConfig({
      ...matchConfig,
      tutorial: false,
      seed: Math.floor(Math.random() * 100000),
    })
    setMatchNonce((n) => n + 1)
  }

  if (matchConfig) {
    return (
      <Suspense fallback={<div className="valley-loading" role="status">Opening the valley…</div>}>
        <GameView
          key={matchNonce}
          matchConfig={matchConfig}
          clientId={clientId}
          modelLooks={modelLooks}
          onModelLook={chooseModel}
          onExitToLobby={() => setMatchConfig(null)}
          onPlayAgain={handlePlayAgain}
        />
      </Suspense>
    )
  }

  return <Lobby clientId={clientId} onStartMatch={handleStartMatch} modelLooks={modelLooks} onModelLook={chooseModel} />
}

export default App
