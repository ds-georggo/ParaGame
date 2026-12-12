import { UNIT_TYPES } from '../game/constants'

export function GraphicsSelect({ quality, onChange }) {
  return (
    <label className="graphics-select">
      Graphics
      <select value={quality} onChange={(event) => onChange(event.target.value)}>
        <option value="low">Low · no shadows</option>
        <option value="medium">Medium · balanced</option>
        <option value="high">High · full detail</option>
      </select>
    </label>
  )
}

export function ModelSwitch({ species, looks, onChange, status }) {
  const look = looks[species] ?? 'sculpted'
  return (
    <div className="model-switch" role="group" aria-label={`Compare ${UNIT_TYPES[species].name} models`}
      onKeyDown={(e) => { if (e.code === 'Space') e.stopPropagation() }}>
      {['classic', 'sculpted'].map((value) => (
        <button key={value} type="button" aria-pressed={look === value} onClick={() => onChange(species, value)}>
          {value === 'classic' ? 'Classic' : species === 'raptor' ? 'Feathered' : 'Sculpted'}
        </button>
      ))}
      {look !== 'classic' && (status === 'loading' || status === 'error') && (
        <small role="status">{status === 'loading' ? 'Loading model…' : 'Model unavailable · showing classic'}</small>
      )}
    </div>
  )
}
