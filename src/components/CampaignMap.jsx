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
                  <radialGradient id="oceanGrad" cx="48%" cy="46%" r="68%">
                    <stop offset="0%" stopColor="#264c56" />
                    <stop offset="100%" stopColor="#122328" />
                  </radialGradient>
                  <linearGradient id="landGrad" x1="0" y1="1" x2="1" y2="0">
                    <stop offset="0%" stopColor="#587c3e" />
                    <stop offset="28%" stopColor="#a67d47" />
                    <stop offset="52%" stopColor="#467459" />
                    <stop offset="76%" stopColor="#6e503f" />
                    <stop offset="100%" stopColor="#4b3c38" />
                  </linearGradient>
                  <filter id="landShadow" x="-10%" y="-10%" width="120%" height="120%">
                    <feDropShadow dx="0" dy="6" stdDeviation="8" floodColor="#081316" floodOpacity="0.65" />
                  </filter>
                </defs>
                <rect width="1000" height="560" fill="url(#oceanGrad)" />
                {/* Subtle cartographer graticule lines */}
                <g stroke="#8fb8b2" strokeWidth="0.7" opacity="0.14">
                  <line x1="0" y1="140" x2="1000" y2="140" />
                  <line x1="0" y1="280" x2="1000" y2="280" />
                  <line x1="0" y1="420" x2="1000" y2="420" />
                  <line x1="250" y1="0" x2="250" y2="560" />
                  <line x1="500" y1="0" x2="500" y2="560" />
                  <line x1="750" y1="0" x2="750" y2="560" />
                </g>
                {/* Shallow coastal shelf */}
                <path
                  d="M55,420 C40,305 125,222 238,196 C328,176 404,244 480,230 C552,216 588,110 704,100 C826,90 952,136 960,242 C968,348 886,460 778,470 C674,480 598,450 512,472 C414,495 296,472 208,486 C120,500 68,488 55,420 Z"
                  fill="#2f6670"
                  opacity="0.45"
                />
                {/* Stylized prehistoric landmass */}
                <path
                  d="M70,415 C55,310 135,235 240,210 C325,190 400,260 475,245 C545,230 580,125 695,115 C815,105 935,145 945,240 C955,340 875,445 770,455 C670,465 595,435 510,455 C415,478 300,455 215,470 C130,485 82,475 70,415 Z"
                  fill="url(#landGrad)"
                  stroke="#cbb07c"
                  strokeWidth="3.5"
                  filter="url(#landShadow)"
                />
                {/* Sunken Lagoon inland sea + volcanic mountain peaks + caldera glow */}
                <ellipse cx="485" cy="400" rx="88" ry="44" fill="#1e646e" stroke="#6ea69e" strokeWidth="2" opacity="0.82" />
                <ellipse cx="468" cy="392" rx="30" ry="13" fill="#4f7c58" opacity="0.9" />
                <g fill="#45352d" opacity="0.72">
                  <path d="M594,212 L642,152 L688,212 Z" />
                  <path d="M645,222 L682,175 L720,222 Z" />
                  <path d="M740,342 L788,274 L838,342 Z" />
                </g>
                <circle cx="788" cy="283" r="14" fill="#ef6a2d" opacity="0.55" />
                <circle cx="788" cy="283" r="7" fill="#ffd27d" opacity="0.85" />
                {/* Frontier expedition trail */}
                <polyline
                  points={CAMPAIGN_MISSIONS.map((m) => `${m.mapPos.x * 10},${m.mapPos.y * 5.6}`).join(' ')}
                  fill="none"
                  stroke="#f7dfa9"
                  strokeWidth="3.5"
                  strokeDasharray="10 8"
                  opacity="0.85"
                />
                {/* Cartographer compass rose */}
                <g transform="translate(82, 488)" opacity="0.78">
                  <circle cx="0" cy="0" r="28" fill="#152427" stroke="#c8ab75" strokeWidth="1.5" />
                  <polygon points="0,-24 5,-5 0,-9 -5,-5" fill="#f3c978" />
                  <polygon points="0,24 5,5 0,9 -5,5" fill="#9a8864" />
                  <polygon points="24,0 5,5 9,0 5,-5" fill="#9a8864" />
                  <polygon points="-24,0 -5,5 -9,0 -5,-5" fill="#9a8864" />
                  <text x="0" y="-31" textAnchor="middle" fill="#f5dfb0" fontSize="11" fontWeight="700" fontFamily="Georgia, serif">N</text>
                </g>
                {/* Map title cartouche */}
                <g transform="translate(18, 18)">
                  <rect x="0" y="0" width="236" height="44" rx="4" fill="#17231fe0" stroke="#a68a5c" strokeWidth="1.4" />
                  <text x="14" y="19" fill="#f0c479" fontSize="10.5" fontWeight="700" letterSpacing="2" fontFamily="Segoe UI, sans-serif">PRIMORDIAL VALLEY</text>
                  <text x="14" y="34" fill="#d7cbb2" fontSize="11" fontStyle="italic" fontFamily="Georgia, serif">Expedition Chart · 6 Regions</text>
                </g>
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
              <span><strong>Expedition:</strong> Meadow → Canyon → Lagoon → Highlands → Caldera → Grand Pangea</span>
              <span><strong>Medals:</strong> ★ Clear · ★★ Bonus · ★★★ Par Time</span>
            </div>
          </section>

          {/* RIGHT: ILLUSTRATED EXPEDITION DOSSIER BRIEFING */}
          <aside className="campaign-briefing" aria-label="Mission briefing">
            <div
              className="brief-banner"
              style={{
                background: `linear-gradient(155deg, ${biome.skyTop} 0%, ${biome.groundMid} 58%, ${biome.groundEdge} 100%)`,
              }}
            >
              <div className="brief-banner-top">
                <span className="brief-stage-pill">STAGE {mission.stage} / 6</span>
                <span className="brief-biome-pill">{biome.name}</span>
              </div>
              <h2>{mission.title}</h2>
              {mission.briefing.epigraph && (
                <p className="brief-epigraph">{mission.briefing.epigraph}</p>
              )}
            </div>

            <div className="brief-body">
              <p className="brief-story">{mission.briefing.story}</p>

              <div className="brief-tactic">
                <span className="brief-tactic-badge">FIELD TIP</span>
                <span>{mission.briefing.tactic}</span>
              </div>

              {(mission.unlocksUnits.length > 0 || mission.unlocksBuildings.length > 0) && (
                <div className="brief-section">
                  <div className="brief-label">New Unlocks</div>
                  <div className="brief-unlock-grid">
                    {mission.unlocksBuildings.map((bId) => (
                      <div key={bId} className="unlock-card">
                        <DinoIcon type={bId} color={playerColor} size={26} />
                        <div>
                          <strong>{BUILDING_TYPES[bId]?.name || bId}</strong>
                          <small>Structure · [{BUILDING_TYPES[bId]?.hotkey}]</small>
                        </div>
                      </div>
                    ))}
                    {mission.unlocksUnits.map((uId) => (
                      <div key={uId} className="unlock-card">
                        <DinoIcon type={uId} color={playerColor} size={26} />
                        <div>
                          <strong>{UNIT_TYPES[uId]?.name || uId}</strong>
                          <small>{UNIT_TYPES[uId]?.roleTag} · [{UNIT_TYPES[uId]?.hotkey}]</small>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="brief-section">
                <div className="brief-label">Victory Objectives</div>
                <div className="brief-obj-cards">
                  {mission.objectives.map((o, idx) => (
                    <div key={o.id} className="brief-obj-card">
                      <span className="brief-obj-idx">0{idx + 1}</span>
                      <span>{o.label}</span>
                    </div>
                  ))}
                  {mission.bonusObjective && (
                    <div className="brief-obj-card bonus">
                      <span className="brief-obj-idx">★</span>
                      <span>{mission.bonusObjective.label.replace(/^Bonus:\s*/i, '')}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="brief-medals">
                <div className={`medal-slot ${(record?.stars || 0) >= 1 ? 'earned' : ''}`}>
                  <span>★</span> Clear
                </div>
                <div className={`medal-slot ${(record?.stars || 0) >= 2 ? 'earned' : ''}`}>
                  <span>★★</span> Bonus
                </div>
                <div className={`medal-slot ${(record?.stars || 0) >= 3 ? 'earned' : ''}`}>
                  <span>★★★</span> ≤ {formatTime(mission.parTime)}
                </div>
                {record?.completed && (
                  <div className="medal-best">Best {formatTime(record.bestTime)}</div>
                )}
              </div>

              <div className="brief-footer">
                <div className="brief-difficulty">
                  <span className="brief-label">AI Difficulty</span>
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
              </div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  )
}
