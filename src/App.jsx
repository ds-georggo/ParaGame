import { lazy, Suspense, useMemo, useState } from 'react'
import { Lobby } from './components/Lobby'
import { CampaignMap } from './components/CampaignMap'
import { getNextMission } from './game/campaign'
import { assignBannerColors } from './game/constants'
import { readSetting, writeSetting } from './lib/storage'

const GameView = lazy(() => import('./components/GameView').then((module) => ({ default: module.GameView })))

function getOrCreateClientId() {
  const key = 'paragame_client_id'
  let id = readSetting(key, 'sessionStorage')
  if (!id) {
    id = `p_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`
    writeSetting(key, id, 'sessionStorage')
  }
  return id
}

function App() {
  const clientId = useMemo(() => getOrCreateClientId(), [])
  const [matchConfig, setMatchConfig] = useState(null)
  const [matchNonce, setMatchNonce] = useState(0)
  const [returnRoom, setReturnRoom] = useState(null)
  const [quality, setQuality] = useState(() => readSetting('paragame_graphics') || 'medium')
  const changeQuality = (value) => {
    setQuality(value)
    writeSetting('paragame_graphics', value)
  }
  const [campaignOpen, setCampaignOpen] = useState(false)
  const [campaignMeta, setCampaignMeta] = useState({ name: 'DinoCommander', color: '#2563eb', missionId: null })
  const [modelLooks, setModelLooks] = useState({})
  const chooseModel = (species, look) => setModelLooks((previous) => ({ ...previous, [species]: look }))

  const handleStartMatch = (config) => {
    setReturnRoom(config.mode === 'multiplayer' ? config.roomCode : null)
    if (config.scenario) {
      const { name, color } = config.factions[0]
      setCampaignMeta({ name, color, missionId: config.scenario.id, difficulty: config.difficulty })
    }
    setCampaignOpen(false)
    setMatchConfig(config)
    setMatchNonce((n) => n + 1)
  }

  const handleOpenCampaign = ({ playerName, playerColor, missionId = null }) => {
    setCampaignMeta({
      name: playerName || campaignMeta.name,
      color: playerColor || campaignMeta.color,
      missionId,
    })
    setMatchConfig(null)
    setCampaignOpen(true)
  }

  const handleLaunchCampaignMission = (mission, difficulty = 'standard') => {
    const factions = mission.factions.map((f, idx) =>
      idx === 0
        ? { ...f, name: campaignMeta.name || 'DinoCommander', color: campaignMeta.color || f.color, clientId }
        : { ...f, clientId: null },
    )
    handleStartMatch({
      mode: 'campaign',
      tutorial: false,
      roomCode: `STAGE ${mission.stage}`,
      factions: assignBannerColors(factions),
      localFactionId: factions[0].id,
      hostClientId: clientId,
      seed: mission.seed,
      scenario: mission,
      difficulty,
    })
  }

  const handleNextCampaignMission = () => {
    const currentId = matchConfig?.scenario?.id
    if (!currentId) return
    const next = getNextMission(currentId)
    if (next) {
      handleLaunchCampaignMission(next, matchConfig.difficulty || 'standard')
    } else {
      handleOpenCampaign({ missionId: currentId })
    }
  }

  const handlePlayAgain = (keepTutorial = false) => {
    if (!matchConfig || matchConfig.mode === 'multiplayer') return
    setMatchConfig({
      ...matchConfig,
      checkpoint: null,
      tutorial: keepTutorial && matchConfig.tutorial,
      seed: matchConfig.scenario ? matchConfig.scenario.seed : Math.floor(Math.random() * 100000),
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
          quality={quality}
          onQualityChange={changeQuality}
          modelLooks={modelLooks}
          onModelLook={chooseModel}
          onExitToLobby={() => {
            if (matchConfig.mode === 'campaign') {
              setMatchConfig(null)
              setCampaignOpen(true)
            } else {
              setMatchConfig(null)
            }
          }}
          onPlayAgain={() => handlePlayAgain()}
          onRestart={() => handlePlayAgain(true)}
          onNextMission={matchConfig.mode === 'campaign' ? handleNextCampaignMission : undefined}
        />
      </Suspense>
    )
  }

  if (campaignOpen) {
    return (
      <CampaignMap
        playerName={campaignMeta.name}
        playerColor={campaignMeta.color}
        initialMissionId={campaignMeta.missionId}
        initialDifficulty={campaignMeta.difficulty}
        onLaunchMission={handleLaunchCampaignMission}
        onBack={() => setCampaignOpen(false)}
      />
    )
  }

  return (
    <Lobby
      clientId={clientId}
      initialRoom={returnRoom}
      quality={quality}
      onQualityChange={changeQuality}
      onStartMatch={handleStartMatch}
      onOpenCampaign={handleOpenCampaign}
      modelLooks={modelLooks}
      onModelLook={chooseModel}
    />
  )
}

export default App
