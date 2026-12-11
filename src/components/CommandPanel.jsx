import { useId, useState } from 'react'
import { BUILDING_LIST, BUILDING_TYPES, MAX_QUEUE_LENGTH, UNIT_LIST } from '../game/constants'
import { getUnlockStageForBuilding, getUnlockStageForUnit } from '../game/campaign'
import { DinoIcon, OrderMark } from './DinoIcons'

const RESOURCES = ['food', 'wood', 'stone', 'amber']
const ORDERS = [
  ['attack_move', 'Attack-Move', 'V', 'Advance to a point, engaging enemies on the way.'],
  ['stop', 'Stop', 'B', 'Cancel the current orders of the selected units.'],
  ['hold', 'Hold', 'N', 'Stand ground and attack only enemies within reach.'],
  ['rally', 'Rally Point', 'G', 'Send newly hatched military units to a point on the map.'],
]

export function CommandPanel({
  me,
  nest,
  hasForager,
  mode,
  allowedUnits = null,
  allowedBuildings = null,
  onTrain,
  onBuild,
  onMode,
  onStop,
  onHold,
  onArmy,
}) {
  const [hover, setHover] = useState(null)
  const [focus, setFocus] = useState(null)
  const tipId = useId()
  const train = UNIT_LIST.map((unit) => {
    const campaignLocked = allowedUnits && !allowedUnits.includes(unit.id)
    return {
      spec: unit, kind: 'train', title: `Train ${unit.name}`, role: unit.roleTag,
      description: `${unit.strengths} · ${unit.maxHp} HP · ${unit.damage} attack · ${unit.armor} armor`,
      requirement: campaignLocked
        ? `Campaign Stage ${getUnlockStageForUnit(unit.id)}`
        : unit.requiresBuilding ? BUILDING_TYPES[unit.requiresBuilding].name : 'Great Nest',
      blocked: campaignLocked ? `Unlocks in Stage ${getUnlockStageForUnit(unit.id)}` :
        !nest ? 'No owned Nest' :
        unit.requiresBuilding && !me.unlockedBuildings.includes(unit.requiresBuilding) ? 'Technology locked' :
        me.supplyUsed >= me.supplyCap ? 'Population limit reached' :
        nest.queue.length >= MAX_QUEUE_LENGTH ? 'Hatchery queue full' : null,
      activate: () => onTrain(unit.id),
    }
  })
  const build = BUILDING_LIST.map((building) => {
    const campaignLocked = allowedBuildings && !allowedBuildings.includes(building.id)
    return {
      spec: building, kind: 'build', title: `Build ${building.name}`, description: building.description,
      requirement: campaignLocked ? `Campaign Stage ${getUnlockStageForBuilding(building.id)}` : 'Forager worker',
      blocked: campaignLocked
        ? `Unlocks in Stage ${getUnlockStageForBuilding(building.id)}`
        : hasForager ? null : 'No Forager available',
      pressed: mode === `build:${building.id}`, activate: () => onBuild(building.id),
    }
  })
  const orders = ORDERS.map(([id, name, hotkey, description]) => ({
    spec: { id, shortName: name, hotkey }, kind: 'order', title: name, description,
    pressed: ['attack_move', 'rally'].includes(id) ? mode === id : undefined,
    activate: id === 'stop' ? onStop : id === 'hold' ? onHold : () => onMode(id),
  }))
  const commands = [...train, ...build, ...orders].map((command) => {
    const costs = RESOURCES.filter((key) => command.spec[`${key}Cost`] > 0)
    const short = costs.some((key) => me[key] < command.spec[`${key}Cost`])
    return { ...command, costs, blocked: command.blocked || (short ? 'Not enough resources' : null) }
  })
  const tip = commands.find(({ spec }) => spec.id === (hover ?? focus))

  return (
    <section className="cmd-panel" aria-label="Clan commands" onKeyDown={(e) => {
      if (e.key === 'Escape') { setFocus(null); setHover(null) }
    }}>
      <header className="hud-heading">
        <h2>Clan commands</h2>
        <button type="button" className="select-all-btn" onClick={onArmy} aria-label="Select all army (Space)">
          Select army <kbd>Space</kbd>
        </button>
      </header>
      {tip && (
        <div className="cmd-tooltip" id={tipId} role="tooltip">
          <div className="tip-head"><strong>{tip.title}</strong><kbd>{tip.spec.hotkey}</kbd></div>
          {tip.role && <span className="role-pill">{tip.role}</span>}
          <div className="tip-desc">{tip.description}</div>
          {tip.costs.length > 0 && (
            <div className="tip-costs">{tip.costs.map((key) => (
              <span key={key} className={`tip-cost ${key}`}>{tip.spec[`${key}Cost`]} {key}</span>
            ))}</div>
          )}
          {tip.requirement && <div className="tip-req">Requires: {tip.requirement}</div>}
          {tip.blocked && <strong className="tip-blocked">{tip.blocked}</strong>}
        </div>
      )}
      <div className="cmd-grid">
        {commands.map(({ spec, kind, title, pressed, blocked, activate }) => (
          <button key={spec.id} type="button" className={`cmd-btn ${kind}`} data-command={spec.id}
            aria-label={`${title} (${spec.hotkey})`} aria-disabled={Boolean(blocked)} aria-pressed={pressed}
            aria-describedby={tip?.spec.id === spec.id ? tipId : undefined}
            onMouseEnter={() => setHover(spec.id)} onMouseLeave={() => setHover(null)}
            onFocus={() => setFocus(spec.id)} onBlur={() => setFocus(null)}
            onClick={() => { if (!blocked) activate() }}>
            {kind === 'order' ? <OrderMark type={spec.id} /> : <DinoIcon type={spec.id} color={me.color} size={28} />}
            <span className="cmd-label">{spec.shortName}</span>
            <kbd className="hotkey-badge">{spec.hotkey}</kbd>
            {blocked && <span className="lock-mark" aria-hidden="true" />}
          </button>
        ))}
      </div>
    </section>
  )
}
