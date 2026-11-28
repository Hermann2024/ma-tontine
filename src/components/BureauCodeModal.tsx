import { useState } from 'react'

type Props = {
  title?: string
  description?: string
  label?: string
  submitLabel?: string
  error?: string | null
  onCancel: () => void
  onSubmit: (code: string) => void
}

export function BureauCodeModal({
  title = 'Code bureau',
  description = 'La vue Bureau est protégée. Saisis le code bureau pour continuer.',
  label = 'Code bureau',
  submitLabel = 'Déverrouiller',
  error = null,
  onCancel,
  onSubmit,
}: Props) {
  const [code, setCode] = useState('')

  return (
    <div className="modal-backdrop" onClick={onCancel} role="presentation">
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bureau-code-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="bureau-code-title">{title}</h3>
        <p className="previous-month-muted" style={{ marginTop: 0 }}>
          {description}
        </p>
        <div className="field">
          <label htmlFor="bureau-code-input">{label}</label>
          <input
            id="bureau-code-input"
            type="password"
            inputMode="text"
            autoComplete="one-time-code"
            value={code}
            autoFocus
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && code.trim()) onSubmit(code)
            }}
          />
        </div>
        {error && <p className="saas-error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Annuler
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!code.trim()}
            onClick={() => onSubmit(code)}
          >
            {submitLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
