import { useMemo, useState } from 'react'
import { GameView } from './components/GameView'
import { Lobby } from './components/Lobby'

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

  const handleStartMatch = (config) => {
    setMatchConfig(config)
    setMatchNonce((n) => n + 1)
  }

  const handlePlayAgain = () => {
    if (!matchConfig) return
    setMatchConfig({
      ...matchConfig,
      seed: Math.floor(Math.random() * 100000),
    })
    setMatchNonce((n) => n + 1)
  }

  if (matchConfig) {
    return (
      <GameView
        key={matchNonce}
        matchConfig={matchConfig}
        clientId={clientId}
        onExitToLobby={() => setMatchConfig(null)}
        onPlayAgain={handlePlayAgain}
      />
    )
  }

  return <Lobby clientId={clientId} onStartMatch={handleStartMatch} />
}

export default App
