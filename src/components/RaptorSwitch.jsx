export function RaptorSwitch({ look, onChange, status }) {
  return (
    <div className="raptor-switch" role="group" aria-label="Compare Raptor models"
      onKeyDown={(e) => { if (e.code === 'Space') e.stopPropagation() }}>
      {['classic', 'feathered'].map((value) => (
        <button key={value} type="button" aria-pressed={look === value} onClick={() => onChange(value)}>
          {value === 'classic' ? 'Classic' : 'Feathered'}
        </button>
      ))}
      {look === 'feathered' && (status === 'loading' || status === 'error') && (
        <small role="status">{status === 'loading' ? 'Loading model…' : 'Model unavailable · showing classic'}</small>
      )}
    </div>
  )
}
