import {
  formatDateFr,
  formatMoney,
  interestRemainingOnPeriod,
  isOverdue,
  outstandingLoans,
  totalDue,
} from '../lib/finance'
import { displayName } from '../lib/members'
import type { Loan, Member } from '../types'

interface Props {
  loans: Loan[]
  members: Member[]
  onDelete: (loanId: string) => void
  readOnly?: boolean
}

export function LoanPanel({
  loans,
  members,
  onDelete,
  readOnly = false,
}: Props) {
  const nameOf = (id: string) => {
    const m = members.find((x) => x.id === id)
    return m ? displayName(m) : 'Membre inconnu'
  }

  // Soldés (capital + intérêts à 0) exclus du suivi affiché
  const active = outstandingLoans(loans)

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>Suivi des emprunts</h2>
        </div>
      </div>

      {active.length === 0 ? (
        <div className="empty">Aucun emprunt en cours</div>
      ) : (
        <div className="loan-list">
          {active.map((loan) => (
            <article key={loan.id} className="loan-card">
              <header>
                <strong>{nameOf(loan.memberId)}</strong>
                {isOverdue(loan) ? (
                  <span className="badge badge-danger">En retard</span>
                ) : loan.remainingPrincipal <= 0.009 ? (
                  <span className="badge badge-warn">Intérêts dus</span>
                ) : (
                  <span className="badge badge-warn">Actif</span>
                )}
              </header>
              <div className="meta">
                <div>
                  Emprunt initial : <strong>{formatMoney(loan.originalAmount)}</strong>
                </div>
                <div>
                  Capital restant :{' '}
                  <strong>{formatMoney(loan.remainingPrincipal)}</strong>
                </div>
                <div>
                  Intérêts cumulés (5&nbsp;% / 2&nbsp;mois calendaires) :{' '}
                  <strong>
                    {formatMoney(loan.currentPeriodInterest ?? 0)}
                  </strong>
                </div>
                <div>
                  Intérêts encore dus :{' '}
                  <strong>{formatMoney(interestRemainingOnPeriod(loan))}</strong>
                </div>
                <div>
                  Total encore dû : <strong>{formatMoney(totalDue(loan))}</strong>
                </div>
                {loan.remainingPrincipal > 0.009 && (
                  <div>
                    Prochaine échéance 2&nbsp;mois :{' '}
                    <strong>{formatDateFr(loan.dueDate)}</strong>
                  </div>
                )}
                <div>
                  Emprunté le :{' '}
                  <strong>{formatDateFr(loan.borrowDate)}</strong>
                </div>
                <div>
                  Capital remboursé :{' '}
                  <strong>
                    {formatMoney(
                      loan.payments.reduce((s, p) => s + p.principalPaid, 0),
                    )}
                  </strong>
                </div>
                <div>
                  Intérêts versés :{' '}
                  <strong>
                    {formatMoney(
                      loan.payments.reduce((s, p) => s + p.interestPaid, 0),
                    )}
                  </strong>
                </div>
              </div>
              {loan.payments.length === 0 && !readOnly && (
                <div className="actions">
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => onDelete(loan.id)}
                  >
                    Annuler l&apos;emprunt
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
