import type {
  AssociationSettings,
  Member,
  MemberEntry,
  MonthSession,
} from '../types'
import {
  beneficiaryAmount,
  isSessionBeneficiary,
  normalizeSessionBeneficiaries,
} from '../lib/beneficiaries'
import { potTotalWithRetour } from '../lib/retourEnCaisse'
import { formatMoney, sessionTotals } from '../lib/finance'
import { displayName } from '../lib/members'
import { interestLabel } from '../lib/settings'

interface Props {
  members: Member[]
  session: MonthSession
  settings: AssociationSettings
  onUpdateEntry: (memberId: string, field: keyof MemberEntry, value: number) => void
  onToggleBeneficiary: (memberId: string) => void
  onSetBeneficiaryAmount: (memberId: string, amount: number) => void
  readOnly?: boolean
}

type MoneyField = Exclude<keyof MemberEntry, 'memberId'>

function columnsBefore(settings: AssociationSettings): { key: MoneyField; label: string }[] {
  const cols: { key: MoneyField; label: string }[] = [
    { key: 'cotisation', label: 'Cotisation' },
  ]
  if (settings.enableRepas) cols.push({ key: 'repas', label: 'Repas' })
  if (settings.enableProjet) cols.push({ key: 'projet', label: 'Projet' })
  return cols
}

function columnsAfter(settings: AssociationSettings): { key: MoneyField; label: string }[] {
  const cols: { key: MoneyField; label: string }[] = []
  if (settings.enableFondDeCaisse) {
    cols.push({ key: 'fondDeCaisse', label: 'Fond de caisse' })
  }
  if (settings.enableEpargne) cols.push({ key: 'epargne', label: 'Épargne' })
  if (settings.enableEmprunts) {
    cols.push(
      { key: 'emprunt', label: 'Emprunt' },
      { key: 'remboursement', label: 'Remboursement' },
      { key: 'remboursementInteret', label: 'Remb. intérêt' },
    )
  }
  return cols
}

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
  settings,
  onUpdateEntry,
  onToggleBeneficiary,
  onSetBeneficiaryAmount,
  readOnly = false,
}: Props) {
  if (members.length === 0) {
    return <div className="empty">Aucun membre</div>
  }

  const beforeCols = columnsBefore(settings)
  const afterCols = columnsAfter(settings)
  const totals = sessionTotals(session)
  const cotisationTotal = potTotalWithRetour(session)
  const memberMap = new Map(members.map((m) => [m.id, m]))
  const beneficiaries = normalizeSessionBeneficiaries(session)
  const benefCount = beneficiaries.length
  const maxBenef = settings.maxCotisationBeneficiaries
  const wishesTotal = beneficiaries.reduce((s, b) => s + (b.amount || 0), 0)
  const money = (n: number) => formatMoney(n, settings.currency)

  return (
    <div className="excel-sheet">
      <table className="excel-grid">
        <thead>
          <tr>
            <th>Postulant</th>
            <th>Nom</th>
            {beforeCols.map((f) => (
              <th key={f.key}>{f.label}</th>
            ))}
            <th title="Part souhaitée prélevée sur la cotisation collective">
              Souhait cotisation
            </th>
            {afterCols.map((f) => (
              <th key={f.key}>{f.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {session.entries.map((entry) => {
            const member = memberMap.get(entry.memberId)
            if (!member) return null
            const isBenef = isSessionBeneficiary(session, member.id)
            const atLimit = !isBenef && benefCount >= maxBenef
            const wishAmount = beneficiaryAmount(session, member.id)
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
                        ? `Maximum ${maxBenef} postulants`
                        : 'Postulant à la cotisation (part = souhait)'
                    }
                    onChange={() => onToggleBeneficiary(member.id)}
                  />
                </td>
                <td className="name-cell">{displayName(member)}</td>
                {beforeCols.map((f) => (
                  <MoneyCell
                    key={f.key}
                    value={entry[f.key] || 0}
                    disabled={readOnly}
                    title={
                      f.key === 'cotisation'
                        ? 'Ajouté à la cotisation collective'
                        : undefined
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
                      value={wishAmount === 0 ? '' : wishAmount}
                      placeholder="Souhait"
                      title={`Part prélevée sur la cotisation (${money(cotisationTotal)})`}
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
                {afterCols.map((f) => (
                  <MoneyCell
                    key={f.key}
                    value={entry[f.key] || 0}
                    disabled={readOnly}
                    title={
                      f.key === 'epargne'
                        ? `Épargne (intérêts ${interestLabel(settings)} versés en fin d’année)`
                        : undefined
                    }
                    onChange={(n) => onUpdateEntry(entry.memberId, f.key, n)}
                  />
                ))}
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2}>
              <strong>Totaux</strong>
            </td>
            {beforeCols.map((f) => (
              <td key={`t-${f.key}`}>
                <strong
                  title={
                    f.key === 'cotisation' ? 'Cotisation collective' : undefined
                  }
                >
                  {money(totals[f.key] || 0)}
                </strong>
              </td>
            ))}
            <td>
              <strong>{money(wishesTotal)}</strong>
            </td>
            {afterCols.map((f) => (
              <td key={`t-${f.key}`}>
                <strong
                  title={
                    f.key === 'epargne'
                      ? 'Base des intérêts de fin d’année'
                      : undefined
                  }
                >
                  {money(totals[f.key] || 0)}
                </strong>
              </td>
            ))}
          </tr>
          {beneficiaries.length > 0 && (
            <tr className="pot-dons-row">
              <td
                colSpan={2 + beforeCols.length + 1 + afterCols.length}
              >
                <div className="pot-dons">
                  <span className="pot-dons-label">Parts de cotisation</span>
                  <ul className="pot-dons-list">
                    {beneficiaries.map((b) => {
                      const m = memberMap.get(b.memberId)
                      return (
                        <li key={b.memberId} className="pot-don-item">
                          <span className="pot-don-name">
                            {m ? displayName(m) : '—'}
                          </span>
                          <span className="pot-don-amount">
                            {money(b.amount || 0)}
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
