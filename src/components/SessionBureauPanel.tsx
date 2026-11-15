import { displayName } from '../lib/members'
import type { Member, SessionBureau } from '../types'

interface Props {
  members: Member[]
  bureau: SessionBureau
  readOnly?: boolean
  onChange: (field: keyof SessionBureau, memberId: string | null) => void
}

const ROLES: { key: keyof SessionBureau; label: string }[] = [
  { key: 'presidentId', label: 'Président' },
  { key: 'tresorierId', label: 'Trésorier' },
  { key: 'censeurId', label: 'Censeur' },
  { key: 'commissaireId', label: 'Commissaire au compte' },
]

export function SessionBureauPanel({
  members,
  bureau,
  readOnly = false,
  onChange,
}: Props) {
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Bureau du jour</h2>
        </div>
      </div>

      <div className="toolbar" style={{ alignItems: 'end', flexWrap: 'wrap' }}>
        {ROLES.map((role) => (
          <div className="field" key={role.key}>
            <label htmlFor={`bureau-${role.key}`}>{role.label}</label>
            <select
              id={`bureau-${role.key}`}
              value={bureau[role.key] ?? ''}
              disabled={readOnly}
              onChange={(e) =>
                onChange(role.key, e.target.value ? e.target.value : null)
              }
            >
              <option value="">— Non désigné —</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {displayName(m)}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
    </section>
  )
}
