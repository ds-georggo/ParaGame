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

export function CampaignMap({ playerName, playerColor, initialMissionId, initialDifficulty, onLaunchMission, onBack }) {
  const progress = useMemo(() => loadCampaignProgress(), [])
  const defaultId = useMemo(() => {
    if (initialMissionId && CAMPAIGN_MISSIONS.some((m) => m.id === initialMissionId)) return initialMissionId
    const nextUnfinished = CAMPAIGN_MISSIONS.find(
      (m) => isMissionUnlocked(m, progress) && !progress[m.id]?.completed,
    )
    return nextUnfinished?.id || CAMPAIGN_MISSIONS[CAMPAIGN_MISSIONS.length - 1].id
  }, [initialMissionId, progress])

  const [selectedId, setSelectedId] = useState(defaultId)
  const [difficulty, setDifficulty] = useState(initialDifficulty || 'standard')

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
          <button type="button" className="camp-back-btn" onClick={onBack}>
            <span aria-hidden="true">←</span> Back to Lobby
          </button>
        </header>

        <div className="campaign-grid">
          {/* LEFT: ILLUSTRATED PREHISTORIC CONTINENT MAP */}
          <section className="campaign-map-panel" aria-label="Prehistoric campaign map">
            <div className="camp-map-frame">
              <svg className="camp-map-svg" viewBox="0 0 1000 560" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
                <defs>
                  <radialGradient id="oceanGrad" cx="46%" cy="48%" r="72%">
                    <stop offset="0%" stopColor="#1e444f" />
                    <stop offset="65%" stopColor="#142d35" />
                    <stop offset="100%" stopColor="#0b1a20" />
                  </radialGradient>
                  <linearGradient id="landGrad" x1="0.08" y1="0.85" x2="0.92" y2="0.18">
                    <stop offset="0%" stopColor="#5d8442" />
                    <stop offset="24%" stopColor="#b0824a" />
                    <stop offset="46%" stopColor="#467a5c" />
                    <stop offset="68%" stopColor="#725341" />
                    <stop offset="86%" stopColor="#4c3d39" />
                    <stop offset="100%" stopColor="#657e46" />
                  </linearGradient>
                  <radialGradient id="calderaGlow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#ffe082" stopOpacity="0.95" />
                    <stop offset="45%" stopColor="#f06529" stopOpacity="0.65" />
                    <stop offset="100%" stopColor="#f06529" stopOpacity="0" />
                  </radialGradient>
                  <radialGradient id="mapVignette" cx="50%" cy="50%" r="65%">
                    <stop offset="65%" stopColor="#000000" stopOpacity="0" />
                    <stop offset="100%" stopColor="#071012" stopOpacity="0.52" />
                  </radialGradient>
                  <filter id="landShadow" x="-12%" y="-12%" width="124%" height="124%">
                    <feDropShadow dx="0" dy="8" stdDeviation="10" floodColor="#040c0f" floodOpacity="0.72" />
                  </filter>
                </defs>
                <rect width="1000" height="560" fill="url(#oceanGrad)" />

                {/* Subtle antique sea-chart rhumb lines & grid */}
                <g stroke="#8fc0ba" strokeWidth="0.7" opacity="0.13">
                  <line x1="0" y1="140" x2="1000" y2="140" />
                  <line x1="0" y1="280" x2="1000" y2="280" />
                  <line x1="0" y1="420" x2="1000" y2="420" />
                  <line x1="250" y1="0" x2="250" y2="560" />
                  <line x1="500" y1="0" x2="500" y2="560" />
                  <line x1="750" y1="0" x2="750" y2="560" />
                  <line x1="88" y1="484" x2="960" y2="75" strokeDasharray="4 6" />
                  <line x1="88" y1="484" x2="620" y2="0" strokeDasharray="4 6" />
                </g>

                {/* Outer ocean wave contours hugging the jagged archipelago */}
                <path
                  d="M52,424 L62,365 L48,318 L92,262 L145,222 L205,212 L258,180 L330,194 L392,228 L452,218 L516,178 L566,120 L638,94 L718,108 L792,82 L884,100 L948,158 L964,234 L940,322 L904,394 L848,452 L772,474 L694,458 L620,446 L558,476 L484,484 L412,472 L338,488 L260,468 L192,482 L116,472 Z"
                  fill="none"
                  stroke="#5ba6ab"
                  strokeWidth="1.5"
                  opacity="0.24"
                />
                <path
                  d="M64,414 L74,362 L62,320 L102,272 L154,234 L214,224 L264,194 L328,206 L388,238 L450,230 L512,190 L568,134 L640,108 L714,120 L788,96 L874,112 L934,166 L948,234 L924,316 L892,384 L838,440 L768,460 L692,446 L618,434 L554,462 L484,468 L414,458 L342,472 L264,454 L196,466 L124,458 Z"
                  fill="#2c6973"
                  opacity="0.34"
                />

                {/* Jagged prehistoric main landmass */}
                <path
                  d="M78,408 L88,364 L78,324 L116,282 L166,246 L222,238 L272,210 L328,220 L384,250 L446,242 L506,204 L572,148 L642,124 L712,134 L782,112 L862,126 L918,176 L932,238 L908,312 L878,374 L828,426 L762,444 L692,432 L616,420 L552,448 L484,452 L416,444 L346,456 L268,440 L200,450 L134,444 Z"
                  fill="url(#landGrad)"
                  stroke="#d9be88"
                  strokeWidth="3"
                  strokeLinejoin="round"
                  filter="url(#landShadow)"
                />
                {/* Inner parchment coast highlight */}
                <path
                  d="M84,404 L94,364 L85,326 L122,286 L170,252 L224,244 L274,218 L326,227 L384,256 L448,248 L508,210 L574,155 L642,131 L712,141 L782,119 L856,133 L910,180 L924,238 L901,310 L872,369 L824,420 L760,437 L692,425 L616,414 L550,441 L484,445 L416,437 L346,449 L268,433 L200,443 L138,437 Z"
                  fill="none"
                  stroke="#fff0cc"
                  strokeWidth="1"
                  opacity="0.38"
                />

                {/* Coastal rocky satellite islets */}
                <polygon points="36,368 48,358 56,374 42,382" fill="#5e7844" stroke="#cbb07c" strokeWidth="1.5" />
                <polygon points="944,352 964,344 972,362 954,370" fill="#5d5044" stroke="#cbb07c" strokeWidth="1.5" />
                <polygon points="452,494 476,488 488,502 464,510" fill="#467256" stroke="#cbb07c" strokeWidth="1.5" />
                <polygon points="712,72 736,64 748,80 722,86" fill="#687a4a" stroke="#cbb07c" strokeWidth="1.5" />

                {/* REGION 1 ART (SW): Sunlit Meadow river & conifer clusters */}
                <path d="M120,425 Q158,382 195,368 T252,326" fill="none" stroke="#3c9696" strokeWidth="5" strokeLinecap="round" opacity="0.78" />
                <g fill="#2f5228" opacity="0.72">
                  <polygon points="104,368 112,344 120,368" />
                  <polygon points="118,356 126,332 134,356" />
                  <polygon points="196,422 204,400 212,422" />
                  <polygon points="210,414 218,392 226,414" />
                </g>

                {/* REGION 2 ART (W): Amber Canyon stepped mesas & fault lines */}
                <g opacity="0.72">
                  <polygon points="262,282 282,256 324,256 340,282" fill="#8b5b32" stroke="#d8ad6e" strokeWidth="1.4" />
                  <polygon points="348,296 364,274 396,274 410,296" fill="#7d4f2a" stroke="#d8ad6e" strokeWidth="1.2" />
                  <path d="M276,342 L316,324 L356,336 L396,318" fill="none" stroke="#633c1e" strokeWidth="2.2" strokeLinecap="round" />
                </g>

                {/* REGION 3 ART (S-Center): Organic branching Sunken Lagoon & marsh islets */}
                <path
                  d="M418,412 Q442,366 492,362 Q546,356 572,388 Q584,418 548,434 Q504,444 456,438 Q420,434 418,412 Z"
                  fill="#195c68"
                  stroke="#79b8ae"
                  strokeWidth="2"
                  opacity="0.88"
                />
                <path d="M446,404 Q478,388 518,394 Q544,402 528,418 Q490,424 452,416 Z" fill="#13424c" opacity="0.65" />
                <polygon points="462,386 484,380 492,394 468,398" fill="#4f7e58" stroke="#a6c79c" strokeWidth="1" />
                <polygon points="522,406 544,402 552,414 528,418" fill="#4a7452" stroke="#a6c79c" strokeWidth="1" />

                {/* REGION 4 ART (N-Center): Volcanic Highlands shaded mountain chain */}
                <g opacity="0.86">
                  <polygon points="546,232 590,164 636,232" fill="#473831" />
                  <polygon points="590,164 606,192 590,232 636,232" fill="#322622" />
                  <polygon points="604,244 654,154 704,244" fill="#544138" />
                  <polygon points="654,154 672,188 654,244 704,244" fill="#382a25" />
                  <polygon points="670,232 708,176 746,232" fill="#4d3b32" />
                </g>

                {/* REGION 5 ART (SE): Obsidian Caldera jagged volcano & glowing magma crater */}
                <g>
                  <polygon points="712,374 776,278 846,374" fill="#352927" stroke="#6c5146" strokeWidth="1.5" />
                  <polygon points="776,278 802,316 776,374 846,374" fill="#241b1a" />
                  <circle cx="776" cy="292" r="34" fill="url(#calderaGlow)" />
                  <ellipse cx="776" cy="288" rx="14" ry="7" fill="#ff9436" stroke="#ffe08c" strokeWidth="1.5" />
                  <path d="M776,294 Q784,322 798,348 M770,295 Q756,318 746,342" fill="none" stroke="#ef6a2d" strokeWidth="2.2" opacity="0.75" />
                </g>

                {/* REGION 6 ART (NE): Grand Pangea ancient highland monoliths & crown plateau */}
                <g opacity="0.82">
                  <polygon points="814,194 844,164 892,164 912,194" fill="#5e7642" stroke="#d5bd84" strokeWidth="1.5" />
                  <rect x="844" y="144" width="6" height="22" fill="#d4c298" />
                  <rect x="858" y="138" width="7" height="28" fill="#ebe0be" />
                  <rect x="873" y="146" width="6" height="20" fill="#d4c298" />
                </g>

                {/* Smooth curved expedition route connecting all 6 regions */}
                <path
                  d="M160,381 C215,352 272,312 330,302 C394,292 436,396 490,414 C554,432 586,256 640,235 C700,214 720,352 770,370 C818,386 832,235 860,157"
                  fill="none"
                  stroke="#182019"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  opacity="0.45"
                />
                <path
                  d="M160,381 C215,352 272,312 330,302 C394,292 436,396 490,414 C554,432 586,256 640,235 C700,214 720,352 770,370 C818,386 832,235 860,157"
                  fill="none"
                  stroke="#f8dfa6"
                  strokeWidth="3"
                  strokeDasharray="10 7"
                  strokeLinecap="round"
                  opacity="0.92"
                />

                {/* Ornate 8-point antique compass rose */}
                <g transform="translate(86, 486)" opacity="0.88">
                  <circle cx="0" cy="0" r="32" fill="#102024e6" stroke="#cfa96a" strokeWidth="1.8" />
                  <circle cx="0" cy="0" r="24" fill="none" stroke="#8a744e" strokeWidth="0.9" strokeDasharray="3 3" />
                  <polygon points="0,-28 6,-6 0,-10 -6,-6" fill="#f7ca72" />
                  <polygon points="0,28 6,6 0,10 -6,6" fill="#8f7d5b" />
                  <polygon points="28,0 6,6 10,0 6,-6" fill="#8f7d5b" />
                  <polygon points="-28,0 -6,6 -10,0 -6,-6" fill="#8f7d5b" />
                  <polygon points="17,-17 5,-2 2,-5" fill="#c7a568" />
                  <polygon points="-17,-17 -5,-2 -2,-5" fill="#c7a568" />
                  <polygon points="17,17 5,2 2,5" fill="#c7a568" />
                  <polygon points="-17,17 -5,2 -2,5" fill="#c7a568" />
                  <circle cx="0" cy="0" r="3.5" fill="#fff0c4" />
                  <text x="0" y="-36" textAnchor="middle" fill="#f9e2b0" fontSize="12" fontWeight="700" fontFamily="Georgia, serif">N</text>
                </g>

                {/* Cartouche banner + map scale */}
                <g transform="translate(20, 18)">
                  <rect x="0" y="0" width="256" height="48" rx="4" fill="#14201ce8" stroke="#c29e62" strokeWidth="1.6" />
                  <rect x="4" y="4" width="248" height="40" rx="2" fill="none" stroke="#7d6744" strokeWidth="0.8" />
                  <text x="15" y="21" fill="#f3c677" fontSize="11" fontWeight="800" letterSpacing="2.2" fontFamily="Segoe UI, sans-serif">PRIMORDIAL VALLEY</text>
                  <text x="15" y="37" fill="#dfd2b8" fontSize="11.5" fontStyle="italic" fontFamily="Georgia, serif">Expedition Chart · Six Regions</text>
                </g>

                {/* Aged vignette frame */}
                <rect width="1000" height="560" fill="url(#mapVignette)" />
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
              <span><strong>Medals:</strong> ★ Clear · ★ Bonus · ★ Par time</span>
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
                <div className={`medal-slot ${record?.bonusMet ? 'earned' : ''}`}>
                  <span>★</span> Bonus
                </div>
                <div className={`medal-slot ${record?.parMet ? 'earned' : ''}`}>
                  <span>★</span> ≤ {formatTime(mission.parTime)}
                </div>
                {record?.hardCleared && <div className="medal-slot earned">Hard cleared</div>}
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
