import { useMemo, useState } from 'react'
import {
  BIOMES,
  CAMPAIGN_MISSIONS,
  isMissionUnlocked,
  loadCampaignProgress,
} from '../game/campaign'
import { BUILDING_TYPES, UNIT_TYPES } from '../game/constants'
import { DinoIcon } from './DinoIcons'

function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function StarRow({ count = 0 }) {
  return (
    <span className="camp-stars" aria-label={`${count} of 3 stars`}>
      {[1, 2, 3].map((i) => (
        <span key={i} className={i <= count ? 'star on' : 'star'}>★</span>
      ))}
    </span>
  )
}

export function CampaignMap({ playerName, playerColor, initialMissionId, onLaunchMission, onBack }) {
  const progress = useMemo(() => loadCampaignProgress(), [])
  const defaultId = useMemo(() => {
    if (initialMissionId && CAMPAIGN_MISSIONS.some((m) => m.id === initialMissionId)) return initialMissionId
    const nextUnfinished = CAMPAIGN_MISSIONS.find(
      (m) => isMissionUnlocked(m, progress) && !progress[m.id]?.completed,
    )
    return nextUnfinished?.id || CAMPAIGN_MISSIONS[CAMPAIGN_MISSIONS.length - 1].id
  }, [initialMissionId, progress])

  const [selectedId, setSelectedId] = useState(defaultId)
  const [difficulty, setDifficulty] = useState('standard')

  const mission = CAMPAIGN_MISSIONS.find((m) => m.id === selectedId) || CAMPAIGN_MISSIONS[0]
  const biome = BIOMES[mission.biomeId] || BIOMES.meadow
  const unlocked = isMissionUnlocked(mission, progress)
  const record = progress[mission.id] || null
  const totalStars = CAMPAIGN_MISSIONS.reduce((sum, m) => sum + (progress[m.id]?.stars || 0), 0)
  const clearedCount = CAMPAIGN_MISSIONS.filter((m) => progress[m.id]?.completed).length

  const handleLaunch = () => {
    if (!unlocked) return
    onLaunchMission(mission, difficulty)
  }

  return (
    <main className="lobby-shell campaign-shell">
      <div className="lobby-card campaign-card">
        <header className="lobby-header">
          <div className="lobby-brand">
            <div className="brand-crest">
              <div className="crest-inner">
                <DinoIcon type="trex" color={playerColor} size={36} />
              </div>
            </div>
            <div>
              <strong>Chronicles of the Valley</strong>
              <div className="camp-subline">
                {clearedCount}/{CAMPAIGN_MISSIONS.length} stages cleared · {totalStars}/18 ★ · Commander {playerName}
              </div>
            </div>
          </div>
          <button type="button" className="wood-btn" onClick={onBack}>
            ← Back to Lobby
          </button>
        </header>

        <div className="campaign-grid">
          {/* LEFT: ILLUSTRATED PREHISTORIC CONTINENT MAP */}
          <section className="campaign-map-panel" aria-label="Prehistoric campaign map">
            <div className="camp-map-frame">
              <svg className="camp-map-svg" viewBox="0 0 1000 560" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                <defs>
                  <linearGradient id="oceanGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#1e3c45" />
                    <stop offset="100%" stopColor="#16292e" />
                  </linearGradient>
                  <linearGradient id="landGrad" x1="0" y1="1" x2="1" y2="0">
                    <stop offset="0%" stopColor="#58743c" />
                    <stop offset="32%" stopColor="#9c7847" />
                    <stop offset="56%" stopColor="#4c7457" />
                    <stop offset="78%" stopColor="#6c5242" />
                    <stop offset="100%" stopColor="#4c3e3a" />
                  </linearGradient>
                </defs>
                <rect width="1000" height="560" fill="url(#oceanGrad)" />
                {/* Stylized prehistoric landmass */}
                <path
                  d="M70,415 C55,310 135,235 240,210 C325,190 400,260 475,245 C545,230 580,125 695,115 C815,105 935,145 945,240 C955,340 875,445 770,455 C670,465 595,435 510,455 C415,478 300,455 215,470 C130,485 82,475 70,415 Z"
                  fill="url(#landGrad)"
                  stroke="#b49a6c"
                  strokeWidth="4"
                />
                {/* Decorative topographic ridges & lagoon */}
                <ellipse cx="485" cy="390" rx="85" ry="42" fill="#236670" opacity="0.72" />
                <path d="M600,205 L645,155 L688,205 Z" fill="#4f3e34" opacity="0.65" />
                <path d="M745,325 L790,265 L838,325 Z" fill="#3a2c29" opacity="0.75" />
                <circle cx="790" cy="272" r="10" fill="#d96b34" opacity="0.7" />
                {/* Trail connecting the 6 campaign stages */}
                <polyline
                  points={CAMPAIGN_MISSIONS.map((m) => `${m.mapPos.x * 10},${m.mapPos.y * 5.6}`).join(' ')}
                  fill="none"
                  stroke="#f4d9a3"
                  strokeWidth="3.5"
                  strokeDasharray="10 8"
                  opacity="0.82"
                />
              </svg>

              {CAMPAIGN_MISSIONS.map((m) => {
                const isOpen = isMissionUnlocked(m, progress)
                const rec = progress[m.id]
                const active = m.id === selectedId
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`camp-node ${active ? 'active' : ''} ${rec?.completed ? 'cleared' : ''} ${!isOpen ? 'locked' : ''}`}
                    style={{ left: `${m.mapPos.x}%`, top: `${m.mapPos.y}%` }}
                    onClick={() => setSelectedId(m.id)}
                    aria-pressed={active}
                    aria-label={`Stage ${m.stage}: ${m.title}${!isOpen ? ' (Locked)' : ''}`}
                  >
                    <span className="camp-node-num">{!isOpen ? '🔒' : m.stage}</span>
                    <span className="camp-node-tag">
                      <strong>{m.subtitle}</strong>
                      {rec?.completed && <StarRow count={rec.stars} />}
                    </span>
                  </button>
                )
              })}
            </div>
            <div className="camp-legend">
              <span><strong>Path:</strong> Meadow → Canyon → Lagoon → Highlands → Caldera → Grand Pangea</span>
              <span><strong>Stars:</strong> ★ Clear · ★★ Bonus · ★★★ Par Time</span>
            </div>
          </section>

          {/* RIGHT: MISSION BRIEFING & DIFFICULTY */}
          <aside className="campaign-briefing" aria-label="Mission briefing">
            <div className="brief-kicker">
              STAGE {mission.stage} OF 6 · {biome.name.toUpperCase()}
            </div>
            <h2>{mission.title}</h2>
            <p className="brief-story">{mission.briefing.story}</p>
            <p className="brief-tactic">
              <strong>Tactical Note:</strong> {mission.briefing.tactic}
            </p>

            {(mission.unlocksUnits.length > 0 || mission.unlocksBuildings.length > 0) && (
              <div className="brief-unlocks">
                <div className="brief-label">Unlocks in this stage</div>
                <div className="brief-unlock-chips">
                  {mission.unlocksBuildings.map((bId) => (
                    <span key={bId} className="unlock-chip">
                      <DinoIcon type={bId} color={playerColor} size={20} />
                      {BUILDING_TYPES[bId]?.name || bId}
                    </span>
                  ))}
                  {mission.unlocksUnits.map((uId) => (
                    <span key={uId} className="unlock-chip">
                      <DinoIcon type={uId} color={playerColor} size={20} />
                      {UNIT_TYPES[uId]?.name || uId}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="brief-objectives">
              <div className="brief-label">Mission Objectives</div>
              <ul>
                {mission.objectives.map((o) => (
                  <li key={o.id}>{o.label}</li>
                ))}
              </ul>
              {mission.bonusObjective && (
                <div className="brief-bonus">
                  ★ {mission.bonusObjective.label}
                </div>
              )}
              <div className="brief-par">
                ★★★ Par Time: <strong>{formatTime(mission.parTime)}</strong>
                {record?.completed && (
                  <> · Best: <strong>{formatTime(record.bestTime)}</strong> <StarRow count={record.stars} /></>
                )}
              </div>
            </div>

            <div className="brief-difficulty">
              <span className="brief-label">Difficulty</span>
              <div className="diff-toggle" role="group" aria-label="Mission difficulty">
                <button
                  type="button"
                  aria-pressed={difficulty === 'standard'}
                  onClick={() => setDifficulty('standard')}
                >
                  Standard
                </button>
                <button
                  type="button"
                  aria-pressed={difficulty === 'hard'}
                  onClick={() => setDifficulty('hard')}
                >
                  Hard
                </button>
              </div>
            </div>

            <button
              type="button"
              className="landing-play brief-launch"
              disabled={!unlocked}
              onClick={handleLaunch}
            >
              {unlocked ? (
                <>
                  Launch Stage {mission.stage}
                  <span>{difficulty === 'hard' ? 'Hard AI' : 'Standard AI'}</span>
                  <b aria-hidden="true">→</b>
                </>
              ) : (
                <>Complete Stage {mission.stage - 1} to unlock</>
              )}
            </button>
          </aside>
        </div>
      </div>
    </main>
  )
}
