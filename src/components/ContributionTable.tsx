import {
  MAX_POT_BENEFICIARIES,
  type Member,
  type MemberEntry,
  type MonthSession,
} from '../types'
import {
  beneficiaryAmount,
  isSessionBeneficiary,
  normalizeSessionBeneficiaries,
} from '../lib/beneficiaries'
import { potTotalWithRetour } from '../lib/retourEnCaisse'
import { formatMoney, sessionTotals } from '../lib/finance'
import { displayName } from '../lib/members'

interface Props {
  members: Member[]
  session: MonthSession
  onUpdateEntry: (memberId: string, field: keyof MemberEntry, value: number) => void
  onToggleBeneficiary: (memberId: string) => void
  onSetBeneficiaryAmount: (memberId: string, amount: number) => void
  onEditMember: (member: Member) => void
  onOpenProfile: (member: Member) => void
  onDeleteMember: (member: Member) => void
  readOnly?: boolean
}

type MoneyField = Exclude<keyof MemberEntry, 'memberId'>

/** Colonnes avant Souhait pot */
const BEFORE_SOUHAIT: { key: MoneyField; label: string }[] = [
  { key: 'cotisation', label: 'Cotisation' },
  { key: 'repas', label: 'Repas' },
  { key: 'projet', label: 'Projet' },
]

/** Colonnes après Souhait pot */
const AFTER_SOUHAIT: { key: MoneyField; label: string }[] = [
  { key: 'fondDeCaisse', label: 'Fond de caisse' },
  { key: 'epargne', label: 'Épargne' },
  { key: 'emprunt', label: 'Emprunt' },
  { key: 'remboursement', label: 'Remboursement' },
  { key: 'remboursementInteret', label: 'Remb. intérêt' },
]

function MoneyCell({
  value,
  disabled,
  onChange,
  title,
}: {
  value: number
  disabled: boolean
  onChange: (n: number) => void
  title?: string
}) {
  return (
    <td>
      <input
        type="number"
        min="0"
        step="0.01"
        value={value || ''}
        placeholder="0"
        title={title}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
      />
    </td>
  )
}

export function ContributionTable({
  members,
  session,
  onUpdateEntry,
  onToggleBeneficiary,
  onSetBeneficiaryAmount,
  onEditMember,
  onOpenProfile,
  onDeleteMember,
  readOnly = false,
}: Props) {
  if (members.length === 0) {
    return <div className="empty">Aucun membre</div>
  }

  const totals = sessionTotals(session)
  const potTotal = potTotalWithRetour(session)
  const memberMap = new Map(members.map((m) => [m.id, m]))
  const beneficiaries = normalizeSessionBeneficiaries(session)
  const benefCount = beneficiaries.length
  const wishesTotal = beneficiaries.reduce((s, b) => s + (b.amount || 0), 0)

  return (
    <div className="excel-sheet">
      <table className="excel-grid">
        <thead>
          <tr>
            <th>Postulant</th>
            <th>Nom</th>
            {BEFORE_SOUHAIT.map((f) => (
              <th key={f.key}>{f.label}</th>
            ))}
            <th title="Part souhaitée prélevée sur le pot total">Souhait pot</th>
            {AFTER_SOUHAIT.map((f) => (
              <th key={f.key}>{f.label}</th>
            ))}
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {session.entries.map((entry) => {
            const member = memberMap.get(entry.memberId)
            if (!member) return null
            const isBenef = isSessionBeneficiary(session, member.id)
            const atLimit = !isBenef && benefCount >= MAX_POT_BENEFICIARIES
            const potAmount = beneficiaryAmount(session, member.id)
            return (
              <tr
                key={entry.memberId}
                className={isBenef ? 'beneficiary' : undefined}
              >
                <td>
                  <input
                    type="checkbox"
                    checked={isBenef}
                    disabled={readOnly || atLimit}
                    title={
                      atLimit
                        ? `Maximum ${MAX_POT_BENEFICIARIES} postulants`
                        : 'Postulant au pot (part = souhait, pas la cotisation)'
                    }
                    onChange={() => onToggleBeneficiary(member.id)}
                  />
                </td>
                <td className="name-cell">
                  <button
                    type="button"
                    className="name-link"
                    onClick={() => onOpenProfile(member)}
                  >
                    {member.nom || '—'}
                  </button>
                </td>
                {BEFORE_SOUHAIT.map((f) => (
                  <MoneyCell
                    key={f.key}
                    value={entry[f.key] || 0}
                    disabled={readOnly}
                    title={
                      f.key === 'cotisation' ? 'Ajouté au pot collectif' : undefined
                    }
                    onChange={(n) => onUpdateEntry(entry.memberId, f.key, n)}
                  />
                ))}
                <td>
                  {isBenef ? (
                    <input
                      type="number"
                      min="0"
                      step="1"
                      className="pot-amount-input"
                      value={potAmount === 0 ? '' : potAmount}
                      placeholder="Souhait"
                      title={`Part prélevée sur le pot (${formatMoney(potTotal)})`}
                      disabled={readOnly}
                      onChange={(e) => {
                        const raw = e.target.value
                        onSetBeneficiaryAmount(
                          member.id,
                          raw === '' ? 0 : Number(raw) || 0,
                        )
                      }}
                    />
                  ) : (
                    <span style={{ color: 'var(--ink-soft)' }}>—</span>
                  )}
                </td>
                {AFTER_SOUHAIT.map((f) => (
                  <MoneyCell
                    key={f.key}
                    value={entry[f.key] || 0}
                    disabled={readOnly}
                    title={
                      f.key === 'epargne'
                        ? 'Épargne (intérêts 5 % / 2 mois versés en fin d’année)'
                        : undefined
                    }
                    onChange={(n) => onUpdateEntry(entry.memberId, f.key, n)}
                  />
                ))}
                <td>
                  <select
                    className="action-select"
                    defaultValue=""
                    disabled={readOnly}
                    aria-label={`Actions ${member.nom}`}
                    onChange={(e) => {
                      const value = e.target.value
                      e.target.value = ''
                      if (value === 'edit') onEditMember(member)
                      if (value === 'delete') onDeleteMember(member)
                    }}
                  >
                    <option value="" disabled>
                      Actions
                    </option>
                    <option value="edit">Modifier</option>
                    <option value="delete">Supprimer</option>
                  </select>
                </td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2}>
              <strong>Totaux</strong>
            </td>
            <td>
              <strong title="Pot collectif">{formatMoney(totals.cotisation)}</strong>
            </td>
            <td>
              <strong>{formatMoney(totals.repas)}</strong>
            </td>
            <td>
              <strong>{formatMoney(totals.projet)}</strong>
            </td>
            <td>
              <strong>{formatMoney(wishesTotal)}</strong>
            </td>
            <td>
              <strong>{formatMoney(totals.fondDeCaisse)}</strong>
            </td>
            <td>
              <strong title="Base des intérêts de fin d’année">
                {formatMoney(totals.epargne)}
              </strong>
            </td>
            <td>
              <strong>{formatMoney(totals.emprunt)}</strong>
            </td>
            <td>
              <strong>{formatMoney(totals.remboursement)}</strong>
            </td>
            <td>
              <strong>{formatMoney(totals.remboursementInteret)}</strong>
            </td>
            <td />
          </tr>
          {beneficiaries.length > 0 && (
            <tr className="pot-dons-row">
              <td
                colSpan={
                  2 +
                  BEFORE_SOUHAIT.length +
                  1 +
                  AFTER_SOUHAIT.length +
                  1
                }
              >
                <div className="pot-dons">
                  <span className="pot-dons-label">Dons du pot</span>
                  <ul className="pot-dons-list">
                    {beneficiaries.map((b) => {
                      const m = memberMap.get(b.memberId)
                      return (
                        <li key={b.memberId} className="pot-don-item">
                          <span className="pot-don-name">
                            {m ? displayName(m) : '—'}
                          </span>
                          <span className="pot-don-amount">
                            {formatMoney(b.amount || 0)}
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              </td>
            </tr>
          )}
        </tfoot>
      </table>
    </div>
  )
}
