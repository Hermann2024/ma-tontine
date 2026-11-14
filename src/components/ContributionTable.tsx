import type { Member, MemberEntry, MonthSession } from '../types'
import { formatMoney, sessionTotals } from '../lib/finance'
import { displayName } from '../lib/members'

interface Props {
  members: Member[]
  session: MonthSession
  onUpdateEntry: (memberId: string, field: keyof MemberEntry, value: number) => void
  onSetBeneficiary: (memberId: string | null) => void
  onEditMember: (member: Member) => void
  onOpenProfile: (member: Member) => void
  onDeleteMember: (member: Member) => void
}

const MONEY_FIELDS: { key: keyof MemberEntry; label: string }[] = [
  { key: 'cotisation', label: 'Cotisation' },
  { key: 'repas', label: 'Repas' },
  { key: 'projet', label: 'Projet' },
  { key: 'fondDeCaisse', label: 'Fond de caisse' },
  { key: 'emprunt', label: 'Emprunt' },
  { key: 'remboursement', label: 'Remboursement' },
]

export function ContributionTable({
  members,
  session,
  onUpdateEntry,
  onSetBeneficiary,
  onEditMember,
  onOpenProfile,
  onDeleteMember,
}: Props) {
  if (members.length === 0) {
    return (
      <div className="empty">Aucun membre</div>
    )
  }

  const totals = sessionTotals(session)
  const memberMap = new Map(members.map((m) => [m.id, m]))

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Bénéf.</th>
            <th>Nom</th>
            <th>Poste</th>
            {MONEY_FIELDS.map((f) => (
              <th key={f.key}>{f.label}</th>
            ))}
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {session.entries.map((entry) => {
            const member = memberMap.get(entry.memberId)
            if (!member) return null
            const isBenef = session.beneficiaryId === member.id
            return (
              <tr key={entry.memberId} className={isBenef ? 'beneficiary' : undefined}>
                <td>
                  <input
                    type="radio"
                    name="beneficiary"
                    checked={isBenef}
                    title="Bénéficiaire du mois"
                    onChange={() => onSetBeneficiary(member.id)}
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
                <td>
                  <span className="badge badge-teal">{member.poste || 'Membre'}</span>
                </td>
                {MONEY_FIELDS.map((f) => (
                  <td key={f.key}>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={entry[f.key] || ''}
                      placeholder="0"
                      onChange={(e) =>
                        onUpdateEntry(
                          entry.memberId,
                          f.key,
                          Number(e.target.value) || 0,
                        )
                      }
                    />
                  </td>
                ))}
                <td>
                  <select
                    className="action-select"
                    defaultValue=""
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
            <td colSpan={3}>
              <strong>Totaux</strong>
              {session.beneficiaryId && memberMap.get(session.beneficiaryId) && (
                <span className="badge badge-teal" style={{ marginLeft: '0.6rem' }}>
                  Pot → {displayName(memberMap.get(session.beneficiaryId)!)}
                </span>
              )}
            </td>
            <td>
              <strong>{formatMoney(totals.cotisation)}</strong>
            </td>
            <td>
              <strong>{formatMoney(totals.repas)}</strong>
            </td>
            <td>
              <strong>{formatMoney(totals.projet)}</strong>
            </td>
            <td>
              <strong>{formatMoney(totals.fondDeCaisse)}</strong>
            </td>
            <td>
              <strong>{formatMoney(totals.emprunt)}</strong>
            </td>
            <td>
              <strong>{formatMoney(totals.remboursement)}</strong>
            </td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
