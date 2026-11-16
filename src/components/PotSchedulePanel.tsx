import { MONTHS_FR, type Loan, type Member, type MonthSession } from '../types'
import { formatMoney } from '../lib/finance'
import { downloadMemberSchedulePdf } from '../lib/memberSchedulePdf'
import {
  computeMemberPotRecaps,
  type MemberPotRecap,
  type PotSchedule,
} from '../lib/potSchedule'

interface Props {
  year: number
  asOfMonth: number
  members: Member[]
  sessions: MonthSession[]
  loans: Loan[]
}

function StatusBadge({ status }: { status: MemberPotRecap['status'] }) {
  if (status === 'solde') return <span className="badge badge-ok">Soldé</span>
  if (status === 'en_attente')
    return <span className="badge badge-warn">Pot à saisir</span>
  if (status === 'sans_pot')
    return <span className="badge badge-muted">Sans pot</span>
  return <span className="badge badge-teal">En cours</span>
}

function ScheduleTable({ schedule }: { schedule: PotSchedule }) {
  if (schedule.months.length === 0) return null
  return (
    <div className="excel-sheet">
      <p className="schedule-pot-subtitle">
        Détail pot du {schedule.potLabel} — {formatMoney(schedule.potAmount)}
      </p>
      <table className="excel-grid" style={{ minWidth: 520 }}>
        <thead>
          <tr>
            <th>Mois</th>
            <th>Prévu</th>
            <th>Versé</th>
            <th>Écart</th>
            <th>Reste après</th>
          </tr>
        </thead>
        <tbody>
          {schedule.months.map((m) => (
            <tr key={m.month}>
              <td className="name-cell">{m.label}</td>
              <td className="name-cell">{formatMoney(m.expected)}</td>
              <td className="name-cell">{formatMoney(m.paid)}</td>
              <td
                className="name-cell"
                style={{
                  color:
                    m.variance < 0
                      ? 'var(--coral)'
                      : m.variance > 0
                        ? 'var(--ok)'
                        : undefined,
                }}
              >
                {formatMoney(m.variance)}
              </td>
              <td className="name-cell">
                <strong>{formatMoney(m.remainingAfter)}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function PotSchedulePanel({
  year,
  asOfMonth,
  members,
  sessions,
  loans,
}: Props) {
  const recaps = computeMemberPotRecaps(
    sessions,
    members,
    year,
    asOfMonth,
    loans,
  )
  const asOfLabel = MONTHS_FR[asOfMonth - 1] ?? String(asOfMonth)
  const monthsLeft = Math.max(0, 12 - asOfMonth)

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Échéanciers des pots</h2>
          <p>
            Un récapitulatif par membre : pots cumulés (ex. août + septembre),
            cotisations de janvier à {asOfLabel}, emprunts et cotisation à
            ramener
            {monthsLeft > 0
              ? ` — ${monthsLeft} mois restant${monthsLeft > 1 ? 's' : ''}`
              : ''}
            .
          </p>
        </div>
      </div>

      {recaps.length === 0 ? (
        <div className="empty">Aucun membre</div>
      ) : (
        <div className="loan-list">
          {recaps.map((r) => (
            <article key={r.memberId} className="loan-card">
              <header>
                <strong>{r.memberName}</strong>
                <div className="loan-card-actions">
                  <StatusBadge status={r.status} />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    title="Télécharger le détail de ce membre"
                    onClick={() => downloadMemberSchedulePdf(r)}
                  >
                    Télécharger
                  </button>
                </div>
              </header>

              <div className="excel-meta-grid">
                <div>
                  {r.potsCount > 1 ? 'Pots cumulés' : 'Pot reçu'}
                  <strong>
                    {r.potsCount > 0
                      ? `${r.potMonthsLabel} · ${formatMoney(r.potAmountTotal)}`
                      : '—'}
                  </strong>
                </div>
                <div>
                  Cotisé jan. → {asOfLabel}
                  <strong>{formatMoney(r.cotisationsJanToAsOf)}</strong>
                </div>
                <div>
                  Reste à cotiser
                  <strong>{formatMoney(r.remainingToPay)}</strong>
                </div>
                <div>
                  Mensualité / mois restants
                  <strong>
                    {formatMoney(r.nextInstallment)}
                    {r.remainingMonths > 0 ? ` · ${r.remainingMonths} mois` : ''}
                  </strong>
                </div>
              </div>

              <div className="excel-meta-grid schedule-loan-row">
                <div>
                  Emprunt total
                  <strong>{formatMoney(r.empruntTotal)}</strong>
                </div>
                <div>
                  Intérêts générés
                  <strong>{formatMoney(r.interetsGeneres)}</strong>
                </div>
                <div>
                  Intérêts + remboursement
                  <strong>{formatMoney(r.interetsPlusRemboursement)}</strong>
                </div>
              </div>

              <div className="schedule-aramener">
                <div>
                  <span>Cotisation à ramener</span>
                  <small>
                    reste échéancier {formatMoney(r.aRamenerCotisation)} +
                    emprunt {formatMoney(r.aRamenerEmprunt)} + intérêts{' '}
                    {formatMoney(r.aRamenerInterets)}
                  </small>
                </div>
                <strong>{formatMoney(r.aRamenerTotal)}</strong>
              </div>

              {r.schedules.map((s) => (
                <ScheduleTable
                  key={`${s.potSessionId}-${s.memberId}`}
                  schedule={s}
                />
              ))}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
