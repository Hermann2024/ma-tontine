import { formatMoney } from '../lib/finance'
import { computeYearPotSchedules, type PotSchedule } from '../lib/potSchedule'
import type { Member, MonthSession } from '../types'

interface Props {
  year: number
  asOfMonth: number
  members: Member[]
  sessions: MonthSession[]
}

function StatusBadge({ status }: { status: PotSchedule['status'] }) {
  if (status === 'solde') return <span className="badge badge-ok">Soldé</span>
  if (status === 'en_attente')
    return <span className="badge badge-warn">Pot à saisir</span>
  return <span className="badge badge-teal">En cours</span>
}

export function PotSchedulePanel({ year, asOfMonth, members, sessions }: Props) {
  const schedules = computeYearPotSchedules(sessions, members, year, asOfMonth)

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Échéanciers des pots</h2>
        </div>
      </div>

      {schedules.length === 0 ? (
        <div className="empty">Aucun bénéficiaire en {year}</div>
      ) : (
        <div className="loan-list">
          {schedules.map((s) => (
            <article
              key={`${s.potSessionId}-${s.memberId}`}
              className="loan-card"
            >
              <header>
                <strong>{s.memberName}</strong>
                <StatusBadge status={s.status} />
              </header>

              <div className="excel-meta-grid">
                <div>
                  Pot reçu le
                  <strong>{s.potLabel}</strong>
                </div>
                <div>
                  Montant du pot
                  <strong>{formatMoney(s.potAmount)}</strong>
                </div>
                <div>
                  Déjà cotisé avant
                  <strong>{formatMoney(s.previousCotisations)}</strong>
                </div>
                <div>
                  Dette initiale
                  <strong>{formatMoney(s.initialRemaining)}</strong>
                </div>
                <div>
                  Cotisé depuis
                  <strong>{formatMoney(s.paidSincePot)}</strong>
                </div>
                <div>
                  Reste à cotiser
                  <strong>{formatMoney(s.remainingToPay)}</strong>
                </div>
                <div>
                  Mensualité ajustée
                  <strong>{formatMoney(s.nextInstallment)}</strong>
                </div>
                <div>
                  Mois restants
                  <strong>{s.remainingMonths}</strong>
                </div>
              </div>

              {s.months.length > 0 && (
                <div className="excel-sheet">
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
                      {s.months.map((m) => (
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
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
